import type { CrudEntry, MutationUploader, UploadMutationsOptions } from '@powersync/common';
import { FIELD_GROUPS, stampKeyOf } from '@shinka/core';
import { ApiProblem, type ApiClient, type UploadOperation, type UploadResult } from './api';
import { columnsOf, fromStored, isSyncedTable, type SyncedTable } from './tables';

/** Obergrenze je Anfrage laut Vertrag (`UploadRequest.operations.maxItems`). */
export const UPLOAD_BATCH_SIZE = 500;

type Entry = Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData'>;

/**
 * Übersetzt eine lokale Änderung in eine Operation für `POST /v1/sync/upload` (sync/README.md):
 * - PUT sendet alle Spalten ohne `null`.
 * - PATCH sendet die geänderten Spalten und ergänzt jede berührte Feldgruppe vollständig aus der
 *   lokalen Zeile, weil PowerSync nur geänderte Spalten liefert. `field_versions` kommt mit.
 * - DELETE sendet nur Tabelle und ID.
 * JSON-Spalten gehen als Objekt hinaus, Wahrheitswerte als `true` oder `false`.
 */
export function toUploadOperation(entry: Entry, localRow: Readonly<Record<string, unknown>> | null): UploadOperation {
  if (!isSyncedTable(entry.table)) {
    throw new TypeError(`Unbekannte Tabelle in der Upload-Queue: ${entry.table}`);
  }
  const table = entry.table;
  if (entry.op === 'DELETE') {
    return { op: 'DELETE', table, id: entry.id };
  }
  const data = decode(table, entry.opData ?? {});
  if (entry.op === 'PUT') {
    return { op: 'PUT', table, id: entry.id, data: withoutNulls(data) };
  }
  if (localRow !== null) {
    const groups: Readonly<Record<string, readonly string[]>> =
      (FIELD_GROUPS as Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>)[table] ?? {};
    const local = decode(table, localRow);
    for (const field of Object.keys(data)) {
      for (const member of groups[stampKeyOf(table, field)] ?? []) {
        if (!(member in data)) {
          data[member] = local[member] ?? null;
        }
      }
    }
    if (!('field_versions' in data) && 'field_versions' in local) {
      data.field_versions = local.field_versions;
    }
  }
  return { op: 'PATCH', table, id: entry.id, data };
}

function decode(table: SyncedTable, values: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const columns = columnsOf(table);
  const decoded: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(values)) {
    const kind = columns[field];
    if (kind !== undefined) {
      decoded[field] = fromStored(kind, value);
    }
  }
  return decoded;
}

function withoutNulls(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));
}

export interface UploaderOptions {
  readonly api: ApiClient;
  readonly deviceId: () => string;
  readonly batchSize?: number;
  /** Gerät abgemeldet, Konto gesperrt oder unbekannt: Die App trennt und räumt auf (ADR 0012). */
  readonly onProblem?: (problem: ApiProblem) => void;
  /** Vom Server abgelehnte Operationen; er hat sie in `upload_errors` vermerkt (ADR 0005). */
  readonly onRejected?: (results: readonly UploadResult[]) => void;
}

/**
 * Lädt die Upload-Queue in Stapeln hoch. Jeder Status außer einem Fehler der Anfrage selbst
 * schließt die Operation ab: `APPLIED` und `DUPLICATE` sind angekommen, `IGNORED_STALE` und
 * `IGNORED_DELETED` überholt der nächste Sync, `REJECTED` hält der Server fest. Wirft die Anfrage,
 * bleibt der Stapel in der Queue, und PowerSync versucht es später erneut.
 */
export function createUploader(options: UploaderOptions): MutationUploader {
  const batchSize = options.batchSize ?? UPLOAD_BATCH_SIZE;
  return async ({ database, abort }: UploadMutationsOptions) => {
    for (;;) {
      const batch = await database.getCrudBatch(batchSize);
      if (batch === null) {
        return;
      }
      const operations: UploadOperation[] = [];
      for (const entry of batch.crud) {
        const localRow =
          entry.op === 'PATCH' && isSyncedTable(entry.table)
            ? await database.getOptional<Record<string, unknown>>(`SELECT * FROM ${entry.table} WHERE id = ?`, [entry.id])
            : null;
        operations.push(toUploadOperation(entry, localRow));
      }
      let results: readonly UploadResult[];
      try {
        results = await options.api.upload({ deviceId: options.deviceId(), operations }, abort);
      } catch (error) {
        if (error instanceof ApiProblem && (error.kind === 'device-revoked' || error.endsSession)) {
          options.onProblem?.(error);
        }
        throw error;
      }
      const rejected = results.filter((result) => result.status === 'REJECTED');
      if (rejected.length > 0) {
        options.onRejected?.(rejected);
      }
      await batch.complete();
      if (!batch.haveMore) {
        return;
      }
    }
  };
}
