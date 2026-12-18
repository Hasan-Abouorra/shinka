import { Schema, Table, column } from '@powersync/common';
import { SYNCED_TABLES, type ColumnKind } from './tables';

const STORAGE = {
  text: column.text,
  json: column.text,
  integer: column.integer,
  boolean: column.integer,
} as const satisfies Record<ColumnKind, unknown>;

/** Indizes für die Verknüpfungen, über die die Ansichten lesen; das Gerät hält nur eigene Daten. */
const INDEXES: Partial<Record<keyof typeof SYNCED_TABLES, Record<string, string[]>>> = {
  missions: { campaign: ['campaign_id'] },
  quests: { mission: ['mission_id'] },
  quest_items: { quest: ['quest_id'] },
  notes: { quest: ['quest_id'] },
  events: { day: ['local_day'] },
};

function tableOf(name: keyof typeof SYNCED_TABLES): Table {
  const columns = Object.fromEntries(Object.entries(SYNCED_TABLES[name]).map(([column, kind]) => [column, STORAGE[kind]]));
  return new Table(columns, { indexes: INDEXES[name] ?? {} });
}

/** Lokales Schema für PowerSync: jede verteilte Tabelle mit ihren Spalten (ADR 0018). */
export const localSchema = new Schema(
  Object.fromEntries(Object.keys(SYNCED_TABLES).map((name) => [name, tableOf(name as keyof typeof SYNCED_TABLES)])),
);
