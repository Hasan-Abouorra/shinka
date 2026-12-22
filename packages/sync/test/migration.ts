import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

export function readRepoFile(path: string): string {
  return readFileSync(join(REPO_ROOT, path), 'utf8');
}

/** Migrationen in der Reihenfolge, in der Flyway sie anwendet. */
function migrations(): string {
  const directory = join(REPO_ROOT, 'db', 'migrations');
  return readdirSync(directory)
    .filter((name) => /^V\d+__.+\.sql$/.test(name))
    .sort((a, b) => Number(/^V(\d+)/.exec(a)![1]) - Number(/^V(\d+)/.exec(b)![1]))
    .map((name) => readFileSync(join(directory, name), 'utf8'))
    .join('\n');
}

/**
 * Tabellen aller Migrationen mit ihren Spalten und Postgres-Typen, ohne Bedingungen und Schlüssel.
 * Liest `CREATE TABLE` und danach `ALTER TABLE … ADD COLUMN` (seit V4); neue oder geänderte Bedingungen mit
 * `ADD CONSTRAINT` und `DROP CONSTRAINT` ändern keine Spalte. Jede andere Änderung bricht ab, damit sie hier
 * nachgetragen wird, statt still zu fehlen.
 */
export function migrationTables(): Map<string, Map<string, string>> {
  const sql = migrations();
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
  for (const match of sql.matchAll(/ALTER TABLE (\w+) ([^;]*);/gi)) {
    const table = match[1]!;
    const change = match[2]!.trim();
    const columns = tables.get(table);
    if (!columns) {
      throw new Error(`ALTER TABLE auf eine Tabelle, die keine Migration anlegt: ${table}`);
    }
    const added = /^ADD COLUMN (\w+) (\w+)/i.exec(change);
    if (added) {
      columns.set(added[1]!, added[2]!);
    } else if (!/^(ADD|DROP) CONSTRAINT\b/i.test(change)) {
      throw new Error(`migrationTables() kennt diese Änderung nicht: ALTER TABLE ${table} ${change}`);
    }
  }
  return tables;
}
