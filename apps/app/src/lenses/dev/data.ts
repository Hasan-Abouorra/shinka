import { itemPayloads, questPayloads, parsePayload, stepCompletedEvent, type CompletedDevQuest } from '@shinka/lenses';
import type { LocalWriter } from '@shinka/sync';
import type { QuestStore } from '../../quests/actions';
import { parsePayload as questPayloadOf, type QuestRow } from '../../quests/rows';

/**
 * Lesen und Schreiben der Dev-Lens (ADR 0023). Schritte und Bugs sind eigene Zeilen in `quest_items`,
 * Branch, PR, Umgebung und Story Points stehen in der Nutzlast der Quest. Alles geht über den Writer
 * und die Upload-Queue, also auch ohne Netz.
 */

export interface DevItemRow {
  readonly id: string;
  readonly kind: string;
  readonly position: number;
  readonly done: number | boolean;
  readonly payload: string | null;
}

export const ITEMS_OF_QUEST =
  "SELECT id, kind, position, done, payload FROM quest_items WHERE quest_id = ? AND kind IN ('step', 'bug') ORDER BY position, id";

/** Ob ein Schritt seine XP schon gebracht hat: Sein Ereignis trägt einen festen Dedup-Schlüssel. */
export const STEP_EVENT_BY_KEY = "SELECT id FROM events WHERE type = 'dev.step_completed' AND dedup_key = ? LIMIT 1";

/**
 * Aktivität je Tag seit einem Tag (ADR 0023, Punkt 8): abgehakte Schritte, abgehakte Dev-Quests und
 * Fokus-Sessions an Dev-Quests. Dasselbe Abhaken zählt einmal.
 */
export const DEV_ACTIVITY = `SELECT e.local_day AS day, COUNT(DISTINCT COALESCE(e.dedup_key, e.id)) AS count
FROM events e LEFT JOIN quests q ON q.id = json_extract(e.payload, '$.questId')
WHERE e.local_day >= ? AND (
  e.type = 'dev.step_completed'
  OR (e.type = 'quest.completed' AND json_extract(e.payload, '$.stat') = 'DEV')
  OR (e.type = 'focus.session_completed' AND q.lens = 'dev'))
GROUP BY e.local_day`;

/** Abgehakte Dev-Quests seit einem Tag mit ihren Story Points. */
export const DEV_COMPLETIONS = `SELECT e.dedup_key, e.local_day, q.payload AS quest_payload
FROM events e JOIN quests q ON q.id = json_extract(e.payload, '$.questId')
WHERE e.type = 'quest.completed' AND q.lens = 'dev' AND e.local_day >= ?`;

export interface Step {
  readonly id: string;
  readonly title: string;
  readonly done: boolean;
  readonly position: number;
}

export interface Bug {
  readonly id: string;
  readonly title: string;
  readonly severity: 'P1' | 'P2' | 'P3';
  readonly reproSteps: string | null;
  readonly fixed: boolean;
  readonly position: number;
}

function json(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null') as unknown;
  } catch {
    return null;
  }
}

export function stepsOf(rows: readonly DevItemRow[]): Step[] {
  return rows.flatMap((row) => {
    if (row.kind !== 'step') {
      return [];
    }
    const parsed = parsePayload(itemPayloads.step, json(row.payload));
    return parsed.ok ? [{ id: row.id, title: parsed.payload.title, done: Boolean(row.done), position: row.position }] : [];
  });
}

const SEVERITY_ORDER = { P1: 0, P2: 1, P3: 2 } as const;

/** Offene Bugs zuerst, nach Schwere; behobene danach. */
export function bugsOf(rows: readonly DevItemRow[]): Bug[] {
  const bugs = rows.flatMap((row): Bug[] => {
    if (row.kind !== 'bug') {
      return [];
    }
    const parsed = parsePayload(itemPayloads.bug, json(row.payload));
    if (!parsed.ok) {
      return [];
    }
    const { title, severity, reproSteps } = parsed.payload;
    return [{ id: row.id, title, severity, reproSteps: reproSteps ?? null, fixed: Boolean(row.done), position: row.position }];
  });
  return bugs.sort((a, b) => Number(a.fixed) - Number(b.fixed) || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.position - a.position);
}

export interface DevMeta {
  readonly branch: string | null;
  readonly pullRequestUrl: string | null;
  readonly environment: 'local' | 'preview' | 'production' | null;
  readonly storyPoints: number | null;
}

export function devMetaOf(quest: Pick<QuestRow, 'payload'>): DevMeta {
  const parsed = parsePayload(questPayloads.dev, questPayloadOf(quest));
  if (!parsed.ok) {
    return { branch: null, pullRequestUrl: null, environment: null, storyPoints: null };
  }
  const { branch, pullRequestUrl, environment, storyPoints } = parsed.payload;
  return { branch: branch ?? null, pullRequestUrl: pullRequestUrl ?? null, environment: environment ?? null, storyPoints: storyPoints ?? null };
}

export function completedDevQuestsOf(rows: readonly { dedup_key: string | null; local_day: string; quest_payload: string | null }[]): CompletedDevQuest[] {
  return rows.flatMap((row) => {
    if (row.dedup_key === null) {
      return [];
    }
    return [{ dedupKey: row.dedup_key, localDay: row.local_day, storyPoints: devMetaOf({ payload: row.quest_payload }).storyPoints }];
  });
}

export async function addStep(writer: LocalWriter, questId: string, title: string, position: number): Promise<string> {
  const payload = itemPayloads.step.current.parse({ v: 1, title });
  return writer.insert('quest_items', { quest_id: questId, kind: 'step', position, done: false, payload, payload_version: payload.v });
}

/**
 * Hakt einen Schritt ab oder nimmt den Haken zurück. Nur der erste Haken eines Schritts schreibt das
 * Ereignis mit 20 DEV (ADR 0023, Punkt 3); ob es das schon gibt, entscheidet die Datenbank im Moment
 * des Tippens, nicht ein womöglich älterer Stand der Ansicht. Liefert, ob XP dazukamen.
 */
export async function setStepDone(
  store: QuestStore,
  questId: string,
  step: Pick<Step, 'id'>,
  done: boolean,
  context: { readonly now: string; readonly timeZone: string },
): Promise<boolean> {
  await store.writer.update('quest_items', step.id, { done });
  if (!done) {
    return false;
  }
  const event = stepCompletedEvent(questId, step.id, context);
  const earlier = await store.database.getAll<{ id: string }>(STEP_EVENT_BY_KEY, [event.dedupKey]);
  if (earlier.length > 0) {
    return false;
  }
  await store.writer.insert('events', {
    type: event.type,
    occurred_at: event.occurredAt,
    local_day: event.localDay,
    dedup_key: event.dedupKey,
    payload: event.payload,
  });
  return true;
}

export interface BugDraft {
  readonly title: string;
  readonly severity: 'P1' | 'P2' | 'P3';
  readonly reproSteps: string;
}

/** Prüft die Meldung; Fehlertexte sagen, was zu ändern ist. */
export function bugPayloadOf(draft: BugDraft): { ok: true; payload: ReturnType<typeof itemPayloads.bug.current.parse> } | { ok: false; message: string } {
  const title = draft.title.trim().replace(/\s+/gu, ' ');
  if (title === '') {
    return { ok: false, message: 'Beschreib den Bug in einer Zeile.' };
  }
  const repro = draft.reproSteps.trim();
  const parsed = itemPayloads.bug.current.safeParse({
    v: 1,
    title: Array.from(title).slice(0, 200).join(''),
    severity: draft.severity,
    ...(repro === '' ? {} : { reproSteps: repro }),
  });
  return parsed.success ? { ok: true, payload: parsed.data } : { ok: false, message: 'Die Reproduktionsschritte sind zu lang; höchstens 4000 Zeichen.' };
}

export async function reportBug(writer: LocalWriter, questId: string, payload: ReturnType<typeof itemPayloads.bug.current.parse>, position: number): Promise<string> {
  return writer.insert('quest_items', { quest_id: questId, kind: 'bug', position, done: false, payload, payload_version: payload.v });
}

/** „Behoben“ und „Wieder öffnen“; Bugs bringen keine XP (Konzept, Abschnitt Gamification). */
export async function setBugFixed(writer: LocalWriter, id: string, fixed: boolean): Promise<void> {
  await writer.update('quest_items', id, { done: fixed });
}

export async function removeItem(writer: LocalWriter, id: string): Promise<void> {
  await writer.remove('quest_items', id);
}

/** Schreibt Branch, PR, Umgebung und Story Points; die übrigen Felder der Nutzlast bleiben. */
export async function updateDevMeta(writer: LocalWriter, quest: Pick<QuestRow, 'id' | 'payload'>, meta: DevMeta): Promise<void> {
  const current = questPayloadOf(quest);
  const base = typeof current === 'object' && current !== null ? (current as Record<string, unknown>) : {};
  const next: Record<string, unknown> = { ...base, v: 1 };
  for (const [key, value] of Object.entries(meta)) {
    if (value === null) {
      delete next[key];
    } else {
      next[key] = value;
    }
  }
  const payload = questPayloads.dev.current.parse(next);
  await writer.update('quests', quest.id, { lens: 'dev', payload });
}
