/** Eine Zeile aus `quests`, wie die Screens sie lesen; JSON-Spalten kommen als Text. */
export interface QuestRow {
  readonly id: string;
  readonly title: string;
  readonly lens: string;
  readonly status: string;
  readonly priority: number;
  readonly due_on: string | null;
  readonly due_at: string | null;
  readonly due_tz: string | null;
  readonly recurrence_rule: string | null;
  readonly payload: string | null;
  readonly created_at: string | null;
  readonly updated_at: string | null;
}

export const QUEST_COLUMNS =
  'id, title, lens, status, priority, due_on, due_at, due_tz, recurrence_rule, payload, created_at, updated_at';

/** Archivierte Quests zeigt die Liste nicht; sie bleiben für Export und Verlauf. */
export const VISIBLE_QUESTS = `SELECT ${QUEST_COLUMNS} FROM quests WHERE status <> 'archived'`;

export function parsePayload(row: Pick<QuestRow, 'payload'>): unknown {
  if (row.payload === null) {
    return {};
  }
  try {
    return JSON.parse(row.payload) as unknown;
  } catch {
    return {};
  }
}

/** Anzahl der Elemente je Quest, etwa Schritte; bei Fitness-Quests die Sätze der laufenden Einheit. */
export interface ItemCount {
  readonly quest_id: string;
  readonly total: number;
  readonly done: number;
}

/** Übungen und Sätze zählt {@link FITNESS_PROGRESS}; abgehakt heißt dort etwas anderes. */
export const ITEM_COUNTS =
  "SELECT quest_id, COUNT(*) AS total, SUM(CASE WHEN done THEN 1 ELSE 0 END) AS done FROM quest_items WHERE kind NOT IN ('exercise', 'set') GROUP BY quest_id";

/**
 * Fortschritt einer Fitness-Quest (ADR 0022): geplante Sätze aller Übungen und absolvierte Sätze der
 * laufenden Einheit. Die Einheit ist bei wiederkehrenden Quests der fällige Termin, sonst `once`, wie in
 * `occurrenceOf`; ohne Tag gilt der Parameter, heute. Sätze aus Version 1 gehören zu `once`.
 */
export const FITNESS_PROGRESS = `SELECT q.id AS quest_id,
  SUM(CASE WHEN i.kind = 'exercise' THEN COALESCE(json_extract(i.payload, '$.sets'), 0) ELSE 0 END) AS total,
  SUM(CASE WHEN i.kind = 'set' AND COALESCE(json_extract(i.payload, '$.occurrence'), 'once') =
    (CASE WHEN q.recurrence_rule IS NOT NULL AND q.recurrence_rule <> '' THEN COALESCE(q.due_on, ?) ELSE 'once' END)
    THEN 1 ELSE 0 END) AS done
FROM quests q JOIN quest_items i ON i.quest_id = q.id
WHERE q.lens = 'fitness' AND i.kind IN ('exercise', 'set')
GROUP BY q.id`;

/** „2 von 4 erledigt“, bei Fitness-Quests „2 von 12 Sätzen“. */
export function itemsLabel(lens: string, items: ItemCount): string {
  return lens === 'fitness' ? `${items.done} von ${items.total} Sätzen` : `${items.done} von ${items.total} erledigt`;
}
