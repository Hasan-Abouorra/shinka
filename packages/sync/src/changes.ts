import type { CrudEntry } from '@powersync/common';
import { policyOf } from '@shinka/core';
import type { UploadOperation } from './api';
import { STORAGE_KEYS, type KeyValueStore } from './local-data';
import { isSyncedTable } from './tables';
import { toUploadOperation } from './upload';
import type { LocalWriter } from './writer';

export const CHANGE_SET_FORMAT = 'shinka-unsent-changes';

/**
 * Änderungen, die das Gerät noch nicht hochgeladen hat (ADR 0012, Punkt 4): als Datei zum
 * Sichern vor dem Abmelden oder als Rettungspaket, wenn der Server das Gerät abgemeldet hat.
 * Jede Änderung hat die Form eines Uploads, mit ihren alten Feldstempeln.
 */
export interface ChangeSet {
  readonly format: typeof CHANGE_SET_FORMAT;
  readonly version: 1;
  readonly userId: string;
  readonly deviceId: string;
  readonly createdAt: string;
  readonly changes: readonly UploadOperation[];
}

/** Was das Lesen der Upload-Queue braucht; PowerSync liefert genau das. */
export interface CrudReader {
  getCrudBatch(limit?: number): Promise<{ readonly crud: readonly CrudEntry[] } | null>;
  getOptional<T>(sql: string, parameters?: unknown[]): Promise<T | null>;
}

/** Genug für jede Upload-Queue eines Geräts; PowerSync liest sie in einem Zug. */
const WHOLE_QUEUE = 1_000_000;

/** Liest die ganze Upload-Queue, ohne etwas daraus zu entfernen. */
export async function readUnsentChanges(database: CrudReader): Promise<UploadOperation[]> {
  const batch = await database.getCrudBatch(WHOLE_QUEUE);
  if (batch === null) {
    return [];
  }
  const changes: UploadOperation[] = [];
  for (const entry of batch.crud) {
    const localRow =
      entry.op === 'PATCH' && isSyncedTable(entry.table)
        ? await database.getOptional<Record<string, unknown>>(`SELECT * FROM ${entry.table} WHERE id = ?`, [entry.id])
        : null;
    changes.push(toUploadOperation(entry, localRow));
  }
  return changes;
}

export function createChangeSet(
  meta: { readonly userId: string; readonly deviceId: string; readonly now: Date },
  changes: readonly UploadOperation[],
): ChangeSet {
  return {
    format: CHANGE_SET_FORMAT,
    version: 1,
    userId: meta.userId,
    deviceId: meta.deviceId,
    createdAt: meta.now.toISOString(),
    changes,
  };
}

/** Prüft eine gespeicherte oder eingelesene Datei; was nicht passt, gilt als nicht vorhanden. */
export function parseChangeSet(text: string): ChangeSet | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.format !== CHANGE_SET_FORMAT || value.version !== 1) {
    return null;
  }
  const { userId, deviceId, createdAt, changes } = value;
  if (typeof userId !== 'string' || typeof deviceId !== 'string' || typeof createdAt !== 'string' || !Array.isArray(changes)) {
    return null;
  }
  if (!changes.every(isOperation)) {
    return null;
  }
  return { format: CHANGE_SET_FORMAT, version: 1, userId, deviceId, createdAt, changes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOperation(value: unknown): value is UploadOperation {
  return (
    isRecord(value) &&
    (value.op === 'PUT' || value.op === 'PATCH' || value.op === 'DELETE') &&
    typeof value.table === 'string' &&
    typeof value.id === 'string' &&
    (value.data === undefined || isRecord(value.data))
  );
}

/** Dateiname zum Sichern, etwa `shinka-ungesendet-2026-12-19T09-30-00.json`. */
export function changeSetFileName(set: ChangeSet): string {
  return `shinka-ungesendet-${set.createdAt.slice(0, 19).replaceAll(':', '-')}.json`;
}

/** Ablage des Rettungspakets; es übersteht das Löschen nach einer Abmeldung durch den Server. */
export interface RescueStore {
  load(): Promise<ChangeSet | null>;
  save(set: ChangeSet): Promise<void>;
  remove(): Promise<void>;
}

/** Rettungspaket als ein kleiner Wert; reicht im Web, wo der localStorage einige Megabyte fasst. */
export function rescueStoreIn(store: KeyValueStore): RescueStore {
  return {
    async load() {
      const text = await store.get(STORAGE_KEYS.rescueBundle);
      if (text === null) {
        return null;
      }
      const set = parseChangeSet(text);
      if (set === null) {
        // Unlesbar, etwa nach einem abgebrochenen Schreiben: hilft niemandem mehr.
        await store.remove(STORAGE_KEYS.rescueBundle);
      }
      return set;
    },
    save: (set) => store.set(STORAGE_KEYS.rescueBundle, JSON.stringify(set)),
    remove: () => store.remove(STORAGE_KEYS.rescueBundle),
  };
}

/** Spalten, die das Schreiben selbst setzt; die alten Werte zählen beim Übernehmen nicht. */
const SET_BY_WRITER = new Set(['id', 'user_id', 'field_versions', 'created_at', 'updated_at']);

export interface ApplyReport {
  readonly applied: number;
  readonly skipped: number;
}

/**
 * Übernimmt gerettete Änderungen als neue Änderungen mit frischen Feldstempeln (ADR 0012,
 * Punkt 4): Eine neue Zeile behält ihre ID, damit Verweise auf sie gültig bleiben; geänderte
 * Felder gehen über das normale Schreiben. Was es nicht mehr gibt, etwa eine inzwischen gelöschte
 * Zeile, wird übersprungen und gezählt.
 */
export async function applyChangeSet(
  set: ChangeSet,
  deps: { readonly writer: LocalWriter; readonly database: Pick<CrudReader, 'getOptional'> },
): Promise<ApplyReport> {
  let applied = 0;
  let skipped = 0;
  for (const change of set.changes) {
    if (!isSyncedTable(change.table)) {
      skipped += 1;
      continue;
    }
    const table = change.table;
    const exists =
      (await deps.database.getOptional<{ id: string }>(`SELECT id FROM ${table} WHERE id = ?`, [change.id])) !== null;
    const editable = policyOf(table) === 'fields-lww';
    const values = Object.fromEntries(Object.entries(change.data ?? {}).filter(([field]) => !SET_BY_WRITER.has(field)));
    try {
      if (change.op === 'DELETE') {
        if (!exists || !editable) {
          skipped += 1;
          continue;
        }
        await deps.writer.remove(table, change.id);
      } else if (exists) {
        if (!editable || Object.keys(values).length === 0) {
          skipped += 1;
          continue;
        }
        await deps.writer.update(table, change.id, values);
      } else if (change.op === 'PUT') {
        await deps.writer.insert(table, values, { id: change.id });
      } else {
        skipped += 1;
        continue;
      }
      applied += 1;
    } catch {
      skipped += 1;
    }
  }
  return { applied, skipped };
}
