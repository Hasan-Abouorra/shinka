import { dueOf, dueToColumns } from '@shinka/core';
import { completeQuest, moveQuest, type BoardStatus, type Completion, type Move, type QuestDraft } from '@shinka/lenses';
import type { LocalWriter } from '@shinka/sync';
import { parsePayload, type QuestRow } from './rows';

/**
 * Schreiboperationen der Quest-Screens (ADR 0020). Sie gehen alle über den Writer mit Feldstempeln
 * und erreichen den Server über die Upload-Queue, auch nach einer Zeit ohne Netz.
 */

/** Legt eine Quest aus der Schnellerfassung an, mit ihren Elementen und auf Wunsch in einer Mission (ADR 0037); liefert die ID. */
export async function createQuest(writer: LocalWriter, draft: QuestDraft, timeZone: string, missionId: string | null = null): Promise<string> {
  if (!draft.valid) {
    throw new RangeError('Die Quest braucht einen Titel.');
  }
  const due = draft.due === null ? dueOf(null, null, timeZone) : dueOf(draft.due.day, draft.due.time, timeZone);
  const id = await writer.insert('quests', {
    title: draft.title,
    lens: draft.lens,
    status: 'open',
    priority: draft.priority,
    ...dueToColumns(due),
    recurrence_rule: draft.recurrence,
    tags: [],
    payload: draft.payload,
    payload_version: draft.payload.v,
    ...(missionId === null ? {} : { mission_id: missionId }),
  });
  for (const [position, item] of draft.items.entries()) {
    await writer.insert('quest_items', {
      quest_id: id,
      kind: item.kind,
      position,
      done: false,
      payload: item.payload,
      payload_version: item.payload.v,
    });
  }
  return id;
}

/** Was die Aktionen brauchen: schreiben und, für die Haken wiederkehrender Quests, lesen. */
export interface QuestStore {
  readonly writer: LocalWriter;
  readonly database: { getAll<T>(sql: string, parameters?: unknown[]): Promise<T[]> };
}

/** Hakt ab: Ereignis anhängen, dann die Quest erledigen oder zum nächsten Termin schieben. */
export async function completeQuestRow(
  store: QuestStore,
  quest: QuestRow,
  context: { readonly now: string; readonly timeZone: string },
): Promise<Completion> {
  const completion = completeQuest({ ...quest, payload: parsePayload(quest) }, context);
  await appendCompletion(store.writer, completion.event);
  await store.writer.update('quests', quest.id, { ...completion.changes });
  await resetStepsForNextOccurrence(store, quest, completion.changes);
  return completion;
}

/** Lenses, deren Schritte bei jedem Termin einer wiederkehrenden Quest wieder offen beginnen. */
const STEPS_PER_OCCURRENCE: ReadonlySet<string> = new Set(['ritual', 'dev']);

/**
 * Springt eine wiederkehrende Quest zum nächsten Termin, beginnt ihre Liste wieder offen: Rituale
 * nach ADR 0013, Punkt 3, Dev-Quests nach ADR 0023, Punkt 3. Die XP der Schritte bleiben; ein Schritt
 * bringt sie nur beim ersten Mal. Ein Termin rückt nur bei wiederkehrenden Quests weiter, daher
 * genügt `due_on` in den Änderungen als Zeichen.
 */
async function resetStepsForNextOccurrence(store: QuestStore, quest: Pick<QuestRow, 'id' | 'lens'>, changes: Completion['changes']): Promise<void> {
  if (!('due_on' in changes) || !STEPS_PER_OCCURRENCE.has(quest.lens)) {
    return;
  }
  const checked = await store.database.getAll<{ id: string }>(
    "SELECT id FROM quest_items WHERE quest_id = ? AND kind = 'step' AND done",
    [quest.id],
  );
  for (const step of checked) {
    await store.writer.update('quest_items', step.id, { done: false });
  }
}

function appendCompletion(writer: LocalWriter, event: Completion['event']): Promise<string> {
  return writer.insert('events', {
    type: event.type,
    occurred_at: event.occurredAt,
    local_day: event.localDay,
    dedup_key: event.dedupKey,
    payload: event.payload,
  });
}

/**
 * Verschiebt auf dem Board (ADR 0021): nach „Fertig“ hakt ab wie das Häkchen, aus „Fertig“ heraus
 * öffnet wieder in der Zielspalte. Liefert `null`, wenn nichts zu tun war.
 */
export async function moveQuestRow(
  store: QuestStore,
  quest: QuestRow,
  target: BoardStatus,
  context: { readonly now: string; readonly timeZone: string },
): Promise<Move | null> {
  const move = moveQuest({ ...quest, payload: parsePayload(quest) }, target, context);
  if (move === null) {
    return null;
  }
  if (move.event !== null) {
    await appendCompletion(store.writer, move.event);
  }
  await store.writer.update('quests', quest.id, { ...move.changes });
  if (move.event !== null) {
    await resetStepsForNextOccurrence(store, quest, move.changes);
  }
  return move;
}

/** Wieder offen; das Ereignis bleibt, und ein erneutes Abhaken zählt nicht doppelt (ADR 0005). */
export function reopenQuest(writer: LocalWriter, id: string): Promise<void> {
  return writer.update('quests', id, { status: 'open' });
}

export function archiveQuest(writer: LocalWriter, id: string): Promise<void> {
  return writer.update('quests', id, { status: 'archived' });
}

/** Löscht die Quest; ihre Elemente löscht der Server mit (ADR 0015). Ereignisse bleiben als Verlauf. */
export function deleteQuest(writer: LocalWriter, id: string): Promise<void> {
  return writer.remove('quests', id);
}
