import { DatabaseSync } from 'node:sqlite';
import { SYNCED_TABLES, type WritableDatabase, type WriteTransaction } from '../src';

/**
 * Eine echte SQLite-Datenbank aus Node für Tests, mit derselben Form wie die Tabellen von PowerSync:
 * jede verteilte Tabelle mit `id` und ihren Spalten, ohne Typzwang wie in SQLite üblich.
 */
export function testDatabase(): { database: WritableDatabase; sqlite: DatabaseSync; rows: (sql: string) => Record<string, unknown>[] } {
  const sqlite = new DatabaseSync(':memory:');
  for (const [table, columns] of Object.entries(SYNCED_TABLES)) {
    sqlite.exec(`CREATE TABLE ${table} (id TEXT PRIMARY KEY, ${Object.keys(columns).join(', ')})`);
  }
  const tx: WriteTransaction = {
    async execute(sql, parameters = []) {
      return sqlite.prepare(sql).run(...(parameters as never[]));
    },
    async getOptional<T>(sql: string, parameters: unknown[] = []) {
      return (sqlite.prepare(sql).get(...(parameters as never[])) as T | undefined) ?? null;
    },
  };
  const database: WritableDatabase = {
    async writeTransaction(callback) {
      sqlite.exec('BEGIN');
      try {
        const result = await callback(tx);
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { database, sqlite, rows: (sql) => sqlite.prepare(sql).all() as Record<string, unknown>[] };
}
