import { describe, expect, it } from 'vitest';
import { SYNCED_TABLES, fromStored, localSchema, toStored, type ColumnKind } from '../src';
import { migrationTables } from './migration';

/** Wie PowerSync die Typen der Quelldatenbank in SQLite ablegt, samt der Art für den Upload. */
const KIND_OF_POSTGRES_TYPE: Record<string, ColumnKind> = {
  uuid: 'text',
  text: 'text',
  date: 'text',
  timestamptz: 'text',
  jsonb: 'json',
  integer: 'integer',
  smallint: 'integer',
  boolean: 'boolean',
};

describe('Lokale Tabellen', () => {
  it('haben dieselben Spalten wie die Migration, mit passender Art', () => {
    const tables = migrationTables();
    for (const [table, columns] of Object.entries(SYNCED_TABLES)) {
      const source = tables.get(table);
      expect(source, table).toBeDefined();
      const expected = Object.fromEntries(
        [...source!].filter(([column]) => column !== 'id').map(([column, type]) => [column, KIND_OF_POSTGRES_TYPE[type]]),
      );
      expect(columns, table).toEqual(expected);
    }
  });

  it('stehen alle im Schema für PowerSync, die ID legt PowerSync selbst an', () => {
    const schema = localSchema.toJSON() as { tables: { name: string; columns: { name: string }[] }[] };
    for (const [table, columns] of Object.entries(SYNCED_TABLES)) {
      const local = schema.tables.find((entry) => entry.name === table);
      expect(local?.columns.map((column) => column.name).sort(), table).toEqual(Object.keys(columns).sort());
    }
  });

  it('übersetzen JSON und Wahrheitswerte hin und zurück, ohne null zu verändern', () => {
    expect(toStored('json', { v: 1 })).toBe('{"v":1}');
    expect(fromStored('json', '{"v":1}')).toEqual({ v: 1 });
    expect(toStored('boolean', true)).toBe(1);
    expect(fromStored('boolean', 0)).toBe(false);
    expect(fromStored('boolean', 1)).toBe(true);
    expect(toStored('text', null)).toBeNull();
    expect(fromStored('json', null)).toBeNull();
  });
});
