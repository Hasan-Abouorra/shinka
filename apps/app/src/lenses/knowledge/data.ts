import {
  compareTimeline,
  insightCapturedEvent,
  itemPayloads,
  parsePayload,
  questPayloads,
  readingProgress,
  researchLabel,
  sourcePercent,
  type SourcePayload,
  type TimelineEntryPayload,
} from '@shinka/lenses';
import type { LocalWriter } from '@shinka/sync';
import { instantOf } from '../../languages/day';
import type { QuestStore } from '../../quests/actions';
import { parsePayload as questPayloadOf, type ItemCount, type QuestRow } from '../../quests/rows';

/**
 * Lesen und Schreiben der Wissens-Lens (ADR 0025). Quellen, Teilfragen und Einträge der Zeitleiste
 * sind Zeilen in `quest_items`, Erkenntnisse stehen in `notes`, Verknüpfungen in `note_links`. Alles
 * geht über den Writer und die Upload-Queue, also auch ohne Netz.
 */

export interface KnowledgeItemRow {
  readonly id: string;
  readonly kind: string;
  readonly position: number;
  readonly done: number | boolean | null;
  readonly payload: string | null;
  readonly updated_at: string | null;
}

export interface NoteRow {
  readonly id: string;
  readonly source_item_id: string | null;
  readonly body: string;
  readonly page: string | null;
  readonly tags: string | null;
  readonly created_at: string | null;
}

export interface LinkRow {
  readonly id: string;
  readonly note_id: string;
  readonly target_note_id: string | null;
  readonly target_item_id: string | null;
}

export const ITEMS_OF_QUEST = `SELECT id, kind, position, done, payload, updated_at FROM quest_items
WHERE quest_id = ? AND kind IN ('source', 'subquestion', 'timeline_entry') ORDER BY position, id`;

/**
 * Neueste Erkenntnis zuerst, wie im Prototyp. Die ID ist eine UUIDv7 aus dem Moment des Anlegens auf dem
 * Gerät; nach ihr ist die Reihenfolge auf allen Geräten gleich, auch bevor der Server `created_at` setzt.
 */
export const NOTES_OF_QUEST = 'SELECT id, source_item_id, body, page, tags, created_at FROM notes WHERE quest_id = ? ORDER BY id DESC';

/** Verknüpfungen, die von einer Erkenntnis dieser Quest ausgehen. */
export const LINKS_OF_QUEST = `SELECT l.id, l.note_id, l.target_note_id, l.target_item_id
FROM note_links l JOIN notes n ON n.id = l.note_id WHERE n.quest_id = ?`;

/** Ob eine Erkenntnis ihre XP schon gebracht hat: Ihr Ereignis trägt einen festen Dedup-Schlüssel. */
export const INSIGHT_EVENT_BY_KEY = "SELECT id FROM events WHERE type = 'knowledge.insight_captured' AND dedup_key = ? LIMIT 1";

/** Teilfragen und Quellen aller Wissens-Quests für die Zeile in Liste und Board. */
export const KNOWLEDGE_PROGRESS = `SELECT i.quest_id, i.kind, i.done, i.payload
FROM quest_items i JOIN quests q ON q.id = i.quest_id
WHERE q.lens = 'knowledge' AND i.kind IN ('source', 'subquestion')`;

export interface Source {
  readonly id: string;
  readonly position: number;
  readonly payload: SourcePayload;
  /** Zeitpunkt der letzten Änderung in Millisekunden; 0, wenn keiner zu erkennen ist. */
  readonly changedAt: number;
}

export interface Subquestion {
  readonly id: string;
  readonly position: number;
  readonly text: string;
  readonly answered: boolean;
}

export interface TimelineEntry {
  readonly id: string;
  readonly position: number;
  readonly payload: TimelineEntryPayload;
}

export interface Insight {
  readonly id: string;
  readonly sourceId: string | null;
  readonly body: string;
  readonly place: string | null;
  readonly tags: readonly string[];
}

function json(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null') as unknown;
  } catch {
    return null;
  }
}

function millisOf(raw: string | null): number {
  const instant = instantOf(raw);
  return instant === null ? 0 : Date.parse(instant);
}

export function sourcesOf(rows: readonly KnowledgeItemRow[]): Source[] {
  return rows.flatMap((row) => {
    if (row.kind !== 'source') {
      return [];
    }
    const parsed = parsePayload(itemPayloads.source, json(row.payload));
    return parsed.ok ? [{ id: row.id, position: row.position, payload: parsed.payload, changedAt: millisOf(row.updated_at) }] : [];
  });
}

export function subquestionsOf(rows: readonly KnowledgeItemRow[]): Subquestion[] {
  return rows.flatMap((row) => {
    if (row.kind !== 'subquestion') {
      return [];
    }
    const parsed = parsePayload(itemPayloads.subquestion, json(row.payload));
    return parsed.ok ? [{ id: row.id, position: row.position, text: parsed.payload.text, answered: Boolean(row.done) }] : [];
  });
}

/** Einträge der Zeitleiste nach Jahr; bei gleichem Jahr in der Reihenfolge des Anlegens. */
export function timelineOf(rows: readonly KnowledgeItemRow[]): TimelineEntry[] {
  const entries = rows.flatMap((row): TimelineEntry[] => {
    if (row.kind !== 'timeline_entry') {
      return [];
    }
    const parsed = parsePayload(itemPayloads.timeline_entry, json(row.payload));
    return parsed.ok ? [{ id: row.id, position: row.position, payload: parsed.payload }] : [];
  });
  return entries.sort(compareTimeline);
}

export function insightsOf(rows: readonly NoteRow[]): Insight[] {
  return rows.map((row) => {
    const tags = json(row.tags);
    return {
      id: row.id,
      sourceId: row.source_item_id,
      body: row.body,
      place: row.page === null || row.page.trim() === '' ? null : row.page,
      tags: Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string') : [],
    };
  });
}

/**
 * „Liest du gerade“: die zuletzt geänderte Quelle, die angefangen und nicht fertig ist. Ohne eine solche
 * Quelle trägt keine die Marke.
 */
export function readingNowOf(sources: readonly Source[]): string | null {
  let best: Source | null = null;
  for (const source of sources) {
    const percent = sourcePercent(source.payload);
    if (percent <= 0 || percent >= 100) {
      continue;
    }
    if (best === null || source.changedAt > best.changedAt || (source.changedAt === best.changedAt && source.id > best.id)) {
      best = source;
    }
  }
  return best?.id ?? null;
}

/** Verknüpfungen einer Quest, ohne doppelte Zeilen: Zwei Geräte können dieselbe Verknüpfung anlegen. */
export interface Links {
  /** Erkenntnisse je Teilfrage oder Eintrag der Zeitleiste. */
  readonly notesOfItem: ReadonlyMap<string, ReadonlySet<string>>;
  /** Teilfragen und Einträge der Zeitleiste je Erkenntnis. */
  readonly itemsOfNote: ReadonlyMap<string, ReadonlySet<string>>;
  /** Verknüpfte Erkenntnisse je Erkenntnis, in beide Richtungen. */
  readonly notesOfNote: ReadonlyMap<string, ReadonlySet<string>>;
}

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
}

/** Nur Verknüpfungen, deren beide Seiten es noch gibt; die Datenbank löscht sie sonst ohnehin mit. */
export function linksOf(rows: readonly LinkRow[], notes: ReadonlySet<string>, items: ReadonlySet<string>): Links {
  const notesOfItem = new Map<string, Set<string>>();
  const itemsOfNote = new Map<string, Set<string>>();
  const notesOfNote = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!notes.has(row.note_id)) {
      continue;
    }
    if (row.target_item_id !== null && items.has(row.target_item_id)) {
      add(notesOfItem, row.target_item_id, row.note_id);
      add(itemsOfNote, row.note_id, row.target_item_id);
    } else if (row.target_note_id !== null && notes.has(row.target_note_id) && row.target_note_id !== row.note_id) {
      add(notesOfNote, row.note_id, row.target_note_id);
      add(notesOfNote, row.target_note_id, row.note_id);
    }
  }
  return { notesOfItem, itemsOfNote, notesOfNote };
}

/** Zeile in Liste und Board, etwa „2 von 5 Teilfragen · 38 % gelesen“; der Balken zeigt die Teilfragen. */
export function knowledgeCountsOf(rows: readonly { quest_id: string; kind: string; done: number | boolean | null; payload: string | null }[]): ItemCount[] {
  const byQuest = new Map<string, { total: number; answered: number; sources: SourcePayload[] }>();
  for (const row of rows) {
    const entry = byQuest.get(row.quest_id) ?? { total: 0, answered: 0, sources: [] };
    byQuest.set(row.quest_id, entry);
    if (row.kind === 'subquestion' && parsePayload(itemPayloads.subquestion, json(row.payload)).ok) {
      entry.total += 1;
      entry.answered += row.done ? 1 : 0;
    } else if (row.kind === 'source') {
      const parsed = parsePayload(itemPayloads.source, json(row.payload));
      if (parsed.ok) {
        entry.sources.push(parsed.payload);
      }
    }
  }
  return [...byQuest].flatMap(([questId, entry]) => {
    const label = researchLabel(entry, readingProgress(entry.sources));
    return label === null ? [] : [{ quest_id: questId, total: entry.total, done: entry.answered, label }];
  });
}

export function researchQuestionOf(quest: Pick<QuestRow, 'payload' | 'title'>): string {
  const parsed = parsePayload(questPayloads.knowledge, questPayloadOf(quest));
  return parsed.ok ? parsed.payload.researchQuestion : quest.title;
}

/** Schreibt die Forschungsfrage; ältere Felder der Nutzlast kennt Version 1 nicht. */
export async function updateResearchQuestion(writer: LocalWriter, questId: string, researchQuestion: string): Promise<void> {
  const payload = questPayloads.knowledge.current.parse({ v: 1, researchQuestion });
  await writer.update('quests', questId, { lens: 'knowledge', payload });
}

export function nextPosition(items: readonly { position: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.position + 1), 0);
}

export async function addSubquestion(writer: LocalWriter, questId: string, text: string, position: number): Promise<string> {
  const payload = itemPayloads.subquestion.current.parse({ v: 2, text });
  return writer.insert('quest_items', { quest_id: questId, kind: 'subquestion', position, done: false, payload, payload_version: payload.v });
}

/** „Beantwortet“ ist der Haken der Zeile; Teilfragen bringen keine XP (ADR 0025). */
export async function setAnswered(writer: LocalWriter, id: string, answered: boolean): Promise<void> {
  await writer.update('quest_items', id, { done: answered });
}

export async function editSubquestion(writer: LocalWriter, id: string, text: string): Promise<void> {
  const payload = itemPayloads.subquestion.current.parse({ v: 2, text });
  await writer.update('quest_items', id, { payload });
}

export async function addSource(writer: LocalWriter, questId: string, payload: SourcePayload, position: number): Promise<string> {
  const checked = itemPayloads.source.current.parse(payload);
  return writer.insert('quest_items', { quest_id: questId, kind: 'source', position, done: false, payload: checked, payload_version: checked.v });
}

export async function updateSource(writer: LocalWriter, id: string, payload: SourcePayload): Promise<void> {
  await writer.update('quest_items', id, { payload: itemPayloads.source.current.parse(payload) });
}

export async function addTimelineEntry(writer: LocalWriter, questId: string, payload: TimelineEntryPayload, position: number): Promise<string> {
  const checked = itemPayloads.timeline_entry.current.parse(payload);
  return writer.insert('quest_items', { quest_id: questId, kind: 'timeline_entry', position, done: false, payload: checked, payload_version: checked.v });
}

export async function updateTimelineEntry(writer: LocalWriter, id: string, payload: TimelineEntryPayload): Promise<void> {
  await writer.update('quest_items', id, { payload: itemPayloads.timeline_entry.current.parse(payload) });
}

/**
 * Entfernt eine Teilfrage oder einen Eintrag der Zeitleiste samt der Verknüpfungen dorthin. Die Datenbank
 * löscht sie beim Server ohnehin mit; lokal verschwinden sie so sofort, auch ohne Netz.
 */
export async function removeItemWithLinks(writer: LocalWriter, id: string, links: readonly LinkRow[]): Promise<void> {
  for (const link of links) {
    if (link.target_item_id === id) {
      await writer.remove('note_links', link.id);
    }
  }
  await writer.remove('quest_items', id);
}

/**
 * Eine Quelle mit Erkenntnissen bleibt (ADR 0025): Sonst verlören die Erkenntnisse ihre Herkunft. Liefert
 * die Meldung, wenn sie bleibt, sonst `null` nach dem Entfernen.
 */
export async function removeSource(writer: LocalWriter, source: Pick<Source, 'id' | 'payload'>, insights: readonly Insight[]): Promise<string | null> {
  const count = insights.filter((insight) => insight.sourceId === source.id).length;
  if (count > 0) {
    return `„${source.payload.title}“ bleibt: ${count === 1 ? 'Eine Erkenntnis stammt' : `${count} Erkenntnisse stammen`} aus dieser Quelle.`;
  }
  await writer.remove('quest_items', source.id);
  return null;
}

/** Was eine Erkenntnis festhält und womit sie verknüpft ist. */
export interface InsightDraft {
  readonly body: string;
  readonly sourceId: string | null;
  readonly place: string | null;
  readonly tags: readonly string[];
  /** Teilfragen, die sie stützt, und Einträge der Zeitleiste, zu denen sie gehört. */
  readonly itemIds: readonly string[];
  readonly noteIds: readonly string[];
}

async function insertLinks(writer: LocalWriter, noteId: string, itemIds: Iterable<string>, noteIds: Iterable<string>): Promise<void> {
  for (const itemId of itemIds) {
    await writer.insert('note_links', { note_id: noteId, target_note_id: null, target_item_id: itemId });
  }
  for (const target of noteIds) {
    if (target !== noteId) {
      await writer.insert('note_links', { note_id: noteId, target_note_id: target, target_item_id: null });
    }
  }
}

/**
 * Hält eine Erkenntnis fest: Notiz, Verknüpfungen, dann das Ereignis mit 15 KNW (ADR 0025, Punkt 3). Die
 * Notiz entsteht zuerst, weil die Verknüpfungen auf sie verweisen; so kommen sie in dieser Reihenfolge beim
 * Server an. Liefert die ID der Notiz und ob XP dazukamen.
 */
export async function captureInsight(
  store: QuestStore,
  questId: string,
  draft: InsightDraft,
  context: { readonly now: string; readonly timeZone: string },
): Promise<{ readonly noteId: string; readonly xp: boolean }> {
  const noteId = await store.writer.insert('notes', {
    quest_id: questId,
    source_item_id: draft.sourceId,
    body: draft.body,
    page: draft.place,
    tags: [...draft.tags],
  });
  await insertLinks(store.writer, noteId, draft.itemIds, draft.noteIds);
  const event = insightCapturedEvent(questId, noteId, context);
  const earlier = await store.database.getAll<{ id: string }>(INSIGHT_EVENT_BY_KEY, [event.dedupKey]);
  if (earlier.length > 0) {
    return { noteId, xp: false };
  }
  await store.writer.insert('events', {
    type: event.type,
    occurred_at: event.occurredAt,
    local_day: event.localDay,
    dedup_key: event.dedupKey,
    payload: event.payload,
  });
  return { noteId, xp: true };
}

/**
 * Ändert eine Erkenntnis. Verknüpfungen werden abgeglichen: Neue kommen dazu, abgewählte verschwinden in
 * beiden Richtungen und samt doppelter Zeilen. Die XP bleiben, wie sie sind.
 */
export async function updateInsight(writer: LocalWriter, noteId: string, draft: InsightDraft, links: readonly LinkRow[]): Promise<void> {
  await writer.update('notes', noteId, { source_item_id: draft.sourceId, body: draft.body, page: draft.place, tags: [...draft.tags] });
  const wantedItems = new Set(draft.itemIds);
  const wantedNotes = new Set(draft.noteIds);
  const haveItems = new Set<string>();
  const haveNotes = new Set<string>();
  for (const link of links) {
    if (link.note_id === noteId && link.target_item_id !== null) {
      if (wantedItems.has(link.target_item_id)) {
        haveItems.add(link.target_item_id);
      } else {
        await writer.remove('note_links', link.id);
      }
      continue;
    }
    const other = link.note_id === noteId ? link.target_note_id : link.target_note_id === noteId ? link.note_id : null;
    if (other === null) {
      continue;
    }
    if (wantedNotes.has(other)) {
      haveNotes.add(other);
    } else {
      await writer.remove('note_links', link.id);
    }
  }
  await insertLinks(
    writer,
    noteId,
    [...wantedItems].filter((id) => !haveItems.has(id)),
    [...wantedNotes].filter((id) => !haveNotes.has(id)),
  );
}

/** Löscht eine Erkenntnis samt ihrer Verknüpfungen in beide Richtungen; ihre XP bleiben. */
export async function removeInsight(writer: LocalWriter, noteId: string, links: readonly LinkRow[]): Promise<void> {
  for (const link of links) {
    if (link.note_id === noteId || link.target_note_id === noteId) {
      await writer.remove('note_links', link.id);
    }
  }
  await writer.remove('notes', noteId);
}
