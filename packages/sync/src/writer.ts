import { policyOf, stampKeyOf, UNSTAMPED_FIELDS, ROW_STAMP_KEY } from '@shinka/core';
import type { DeviceClock } from './clock';
import { columnsOf, isSyncedTable, toStored, type SyncedTable } from './tables';

/** Was das Schreiben von einer Transaktion braucht; PowerSync liefert genau das. */
export interface WriteTransaction {
  execute(sql: string, parameters?: unknown[]): Promise<unknown>;
  getOptional<T>(sql: string, parameters?: unknown[]): Promise<T | null>;
}

export interface WritableDatabase {
  writeTransaction<T>(callback: (tx: WriteTransaction) => Promise<T>): Promise<T>;
}

export interface LocalWriterOptions {
  readonly database: WritableDatabase;
  readonly clock: DeviceClock;
  /** Eigene Nutzer-ID aus der Sitzung; jede neue Zeile gehört diesem Konto. */
  readonly userId: string;
  /** Neue IDs als UUIDv7, die der Server verlangt (ADR 0005). */
  readonly newId: () => string;
  readonly now?: () => Date;
}

export type RowValues = Readonly<Record<string, unknown>>;

export interface LocalWriter {
  /**
   * Legt eine Zeile an, mit einem Stempel für alle Felder; liefert die neue ID. Eine eigene ID geben
   * nur das Übernehmen eines Rettungspakets vor, damit Verweise auf die Zeile gültig bleiben, das
   * Profil, dessen ID die des Kontos ist, und eine neue Sprache, auf die ihre tägliche Quest schon
   * verweist (ADR 0024).
   */
  insert(table: string, values: RowValues, given?: { readonly id?: string }): Promise<string>;
  /** Ändert Felder einer Zeile; jedes geänderte Feld oder jede Feldgruppe bekommt einen neuen Stempel. */
  update(table: string, id: string, changes: RowValues): Promise<void>;
  /** Löscht eine Zeile; wiederherstellen geht nur über die API (ADR 0015). */
  remove(table: string, id: string): Promise<void>;
}

/** Spalten, die das Gerät nie selbst ändert; den Rest der unstempelten Felder setzt der Server. */
const NOT_CHANGEABLE = new Set(['id', 'user_id', 'field_versions', 'created_at', 'updated_at']);

/**
 * Lokales Schreiben mit Feldstempeln (ADR 0011): Werte und Stempel gehen in einer Transaktion in
 * die Zeile, damit der Upload beide zusammen findet. Vor jeder Änderung zieht die Uhr an den
 * Stempeln der Zeile nach, damit die neue Änderung danach sortiert.
 */
export function createLocalWriter(options: LocalWriterOptions): LocalWriter {
  const now = options.now ?? (() => new Date());

  return {
    async insert(table, values, given) {
      const synced = requireTable(table, ['fields-lww', 'append-only']);
      const columns = columnsOf(synced);
      const id = given?.id ?? options.newId();
      const row: Record<string, unknown> = {};
      for (const [field, value] of Object.entries(values)) {
        requireColumn(synced, field);
        if (field === 'id' || field === 'user_id' || field === 'field_versions') {
          throw new TypeError(`${field} setzt das Schreiben selbst`);
        }
        row[field] = toStored(columns[field]!, value);
      }
      row.user_id = options.userId;
      const timestamp = now().toISOString();
      if (policyOf(synced) === 'fields-lww') {
        row.field_versions = JSON.stringify({ [ROW_STAMP_KEY]: options.clock.next() });
        row.created_at ??= timestamp;
        row.updated_at = timestamp;
      }
      const names = Object.keys(row);
      await options.database.writeTransaction((tx) =>
        tx.execute(
          `INSERT INTO ${synced} (id, ${names.join(', ')}) VALUES (?, ${names.map(() => '?').join(', ')})`,
          [id, ...names.map((name) => row[name])],
        ),
      );
      return id;
    },

    async update(table, id, changes) {
      const synced = requireTable(table, ['fields-lww']);
      const columns = columnsOf(synced);
      const fields = Object.keys(changes);
      if (fields.length === 0) {
        return;
      }
      for (const field of fields) {
        requireColumn(synced, field);
        if (NOT_CHANGEABLE.has(field)) {
          throw new TypeError(`${field} ändert das Gerät nicht selbst`);
        }
      }
      await options.database.writeTransaction(async (tx) => {
        const row = await tx.getOptional<{ field_versions: string | null }>(
          `SELECT field_versions FROM ${synced} WHERE id = ?`,
          [id],
        );
        if (row === null) {
          throw new RangeError(`Keine Zeile ${id} in ${synced}`);
        }
        const versions = parseVersions(row.field_versions);
        options.clock.observe(versions);
        const stamp = options.clock.next();
        for (const field of fields) {
          if (!(UNSTAMPED_FIELDS as readonly string[]).includes(field)) {
            versions[stampKeyOf(synced, field)] = stamp;
          }
        }
        const assignments = [...fields.map((field) => `${field} = ?`), 'field_versions = ?', 'updated_at = ?'];
        await tx.execute(`UPDATE ${synced} SET ${assignments.join(', ')} WHERE id = ?`, [
          ...fields.map((field) => toStored(columns[field]!, changes[field])),
          JSON.stringify(versions),
          now().toISOString(),
          id,
        ]);
      });
    },

    async remove(table, id) {
      const synced = requireTable(table, ['fields-lww']);
      await options.database.writeTransaction((tx) => tx.execute(`DELETE FROM ${synced} WHERE id = ?`, [id]));
    },
  };
}

function requireTable(table: string, policies: readonly string[]): SyncedTable {
  const policy = policyOf(table);
  if (!isSyncedTable(table) || policy === undefined || !policies.includes(policy)) {
    throw new TypeError(`In ${table} schreibt das Gerät so nicht (Regel: ${policy ?? 'keine'})`);
  }
  return table;
}

function requireColumn(table: SyncedTable, field: string): void {
  if (!Object.hasOwn(columnsOf(table), field)) {
    throw new TypeError(`Unbekannte Spalte ${table}.${field}`);
  }
}

function parseVersions(text: string | null): Record<string, unknown> {
  if (text === null || text === '') {
    return {};
  }
  const parsed = JSON.parse(text) as unknown;
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? { ...parsed } : {};
}
