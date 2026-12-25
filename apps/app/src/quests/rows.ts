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
  /** Mission der Quest (ADR 0037); kann ins Leere zeigen, bis der Sync die Löschung bringt. */
  readonly mission_id: string | null;
  readonly created_at: string | null;
  readonly updated_at: string | null;
}

export const QUEST_COLUMNS =
  'id, title, lens, status, priority, due_on, due_at, due_tz, recurrence_rule, payload, mission_id, created_at, updated_at';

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

/**
 * Anzahl der Elemente je Quest, etwa Schritte; bei Fitness-Quests die Sätze der laufenden Einheit,
 * bei Dev-Quests die Schritte und dazu die offenen Bugs.
 */
export interface ItemCount {
  readonly quest_id: string;
  readonly total: number;
  readonly done: number;
  readonly bugs?: number;
  /**
   * Fertige Zeile einer Sprach-Quest, etwa „18 fällig · 5 neu“ (ADR 0024), oder einer Wissens-Quest, etwa
   * „2 von 5 Teilfragen · 38 % gelesen“ (ADR 0025).
   */
  readonly label?: string;
}

/**
 * Übungen und Sätze zählt {@link FITNESS_PROGRESS}, Schritte und Bugs von Dev-Quests {@link DEV_PROGRESS},
 * Teilfragen und Quellen von Wissens-Quests `KNOWLEDGE_PROGRESS` der Wissens-Lens.
 */
export const ITEM_COUNTS = `SELECT i.quest_id, COUNT(*) AS total, SUM(CASE WHEN i.done THEN 1 ELSE 0 END) AS done
FROM quest_items i JOIN quests q ON q.id = i.quest_id
WHERE i.kind NOT IN ('exercise', 'set') AND q.lens NOT IN ('dev', 'knowledge') GROUP BY i.quest_id`;

/** Fortschritt einer Dev-Quest (ADR 0023): abgehakte von allen Schritten und die offenen Bugs. */
export const DEV_PROGRESS = `SELECT q.id AS quest_id,
  SUM(CASE WHEN i.kind = 'step' THEN 1 ELSE 0 END) AS total,
  SUM(CASE WHEN i.kind = 'step' AND i.done THEN 1 ELSE 0 END) AS done,
  SUM(CASE WHEN i.kind = 'bug' AND NOT i.done THEN 1 ELSE 0 END) AS bugs
FROM quests q JOIN quest_items i ON i.quest_id = q.id
WHERE q.lens = 'dev' AND i.kind IN ('step', 'bug')
GROUP BY q.id`;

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

/**
 * „2 von 4 erledigt“, bei Fitness-Quests „2 von 12 Sätzen“, bei Dev-Quests „2 von 5 Schritten · 1 offener
 * Bug“; `null`, wenn es nichts zu sagen gibt.
 */
export function itemsLabel(lens: string, items: ItemCount): string | null {
  if (lens === 'language' || lens === 'knowledge') {
    return items.label ?? null;
  }
  if (lens === 'fitness') {
    return `${items.done} von ${items.total} Sätzen`;
  }
  if (lens === 'dev') {
    const bugs = items.bugs ?? 0;
    const parts = [
      items.total > 0 ? `${items.done} von ${items.total} Schritten` : null,
      bugs > 0 ? `${bugs} ${bugs === 1 ? 'offener Bug' : 'offene Bugs'}` : null,
    ].filter((part) => part !== null);
    return parts.length === 0 ? null : parts.join(' · ');
  }
  return `${items.done} von ${items.total} erledigt`;
}
