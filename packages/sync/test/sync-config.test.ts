import { StaticSchema, validateSyncConfig } from '@powersync/service-sync-rules';
import { SYNC_TABLES } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { SYNCED_TABLES } from '../src';
import { migrationTables, readRepoFile } from './migration';

const ACTIVE_ACCOUNT = "user_id IN (SELECT id FROM users WHERE id = auth.user_id() AND status = 'active')";

function streamQueries(): string[] {
  const config = parse(readRepoFile('sync/sync-config.yaml')) as {
    streams: Record<string, { query?: string; queries?: string[] }>;
  };
  return Object.values(config.streams).flatMap((stream) => stream.queries ?? (stream.query ? [stream.query] : []));
}

/** So legt PowerSync die Postgres-Typen der Migration in SQLite ab. */
const SQLITE_TYPE: Record<string, 'text' | 'integer'> = {
  uuid: 'text',
  text: 'text',
  date: 'text',
  timestamptz: 'text',
  jsonb: 'text',
  integer: 'integer',
  smallint: 'integer',
  boolean: 'integer',
};

function sourceSchema(): StaticSchema {
  const tables = [...migrationTables()].map(([name, columns]) => ({
    name,
    columns: [...columns].map(([column, type]) => ({ name: column, internal_type: type, sqlite_type: SQLITE_TYPE[type] })),
  }));
  return new StaticSchema([{ tag: 'default', schemas: [{ name: 'public', tables }] }]);
}

describe('Sync Streams in sync/sync-config.yaml', () => {
  it('übersetzt der Compiler von PowerSync gegen das Schema der Migration ohne Fehler und Warnung', () => {
    const problems = validateSyncConfig(readRepoFile('sync/sync-config.yaml'), {
      schema: sourceSchema(),
      defaultSchema: 'public',
    });
    expect(problems.map((problem) => `${problem.type}: ${problem.message}`)).toEqual([]);
  });

  it('verteilen genau die Tabellen, die laut Sync-Regel auf die Geräte gehören und schon existieren', () => {
    const existing = migrationTables();
    const distributed = Object.entries(SYNC_TABLES)
      .filter(([table, policy]) => (policy === 'fields-lww' || policy === 'append-only') && existing.has(table))
      .map(([table]) => table)
      .sort();
    const streamed = streamQueries()
      .map((query) => /FROM (\w+) WHERE/.exec(query)?.[1])
      .sort();
    expect(streamed).toEqual(distributed);
    expect(Object.keys(SYNCED_TABLES).sort()).toEqual(distributed);
  });

  it('liefern nur Zeilen des eigenen Kontos und nur, solange es aktiv ist', () => {
    for (const query of streamQueries()) {
      expect(query.endsWith(ACTIVE_ACCOUNT), query).toBe(true);
    }
  });

  it('decken sich mit der Publikation für PowerSync, die users für den Kontostatus mitliest', () => {
    const setup = readRepoFile('infra/powersync/source-setup.sql');
    const listed = (pattern: RegExp) =>
      pattern
        .exec(setup)?.[1]!
        .split(',')
        .map((table) => table.trim())
        .sort();
    const expected = [...Object.keys(SYNCED_TABLES), 'users'].sort();
    expect(listed(/CREATE PUBLICATION powersync FOR TABLE\s+([\s\S]*?);/)).toEqual(expected);
    expect(listed(/GRANT SELECT ON TABLE\s+([\s\S]*?)\s+TO/)).toEqual(expected);
  });
});
