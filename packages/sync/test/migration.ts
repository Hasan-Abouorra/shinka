import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

export function readRepoFile(path: string): string {
  return readFileSync(join(REPO_ROOT, path), 'utf8');
}

/** Tabellen der Migration V1 mit ihren Spalten und Postgres-Typen, ohne Bedingungen und Schlüssel. */
export function migrationTables(): Map<string, Map<string, string>> {
  const sql = readRepoFile('db/migrations/V1__initial_schema.sql');
  const tables = new Map<string, Map<string, string>>();
  for (const match of sql.matchAll(/CREATE TABLE (\w+) \(\n([\s\S]*?)\n\);/g)) {
    const columns = new Map<string, string>();
    let depth = 0;
    for (const raw of match[2]!.split('\n')) {
      const line = raw.trim();
      const startsColumn = depth === 0 && /^[a-z_]+\s+[a-z]/.test(line) && !/^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN|EXCLUDE)\b/i.test(line);
      if (startsColumn) {
        const [name, type] = line.split(/\s+/);
        columns.set(name!, type!.replace(/,$/, ''));
      }
      depth += (line.match(/\(/g) ?? []).length - (line.match(/\)/g) ?? []).length;
    }
    tables.set(match[1]!, columns);
  }
  return tables;
}
