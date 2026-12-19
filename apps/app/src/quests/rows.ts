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

/** Anzahl der Elemente je Quest, etwa Sätze einer Fitness-Quest. */
export interface ItemCount {
  readonly quest_id: string;
  readonly total: number;
  readonly done: number;
}

export const ITEM_COUNTS =
  'SELECT quest_id, COUNT(*) AS total, SUM(CASE WHEN done THEN 1 ELSE 0 END) AS done FROM quest_items GROUP BY quest_id';
