import type { CommonPowerSyncDatabase, SyncStatus } from '@powersync/common';
import { useEffect, useState } from 'react';

/** Zeilen einer Abfrage, die sich bei jeder Änderung der beteiligten Tabellen neu lesen. */
export function useRows<T>(database: CommonPowerSyncDatabase | null, sql: string, parameters: readonly unknown[] = []): T[] {
  const [rows, setRows] = useState<T[]>([]);
  const key = JSON.stringify(parameters);
  useEffect(() => {
    if (database === null) {
      return undefined;
    }
    const controller = new AbortController();
    database.watch(
      sql,
      JSON.parse(key) as unknown[],
      { onResult: (result) => setRows((result.rows?._array ?? []) as T[]) },
      { signal: controller.signal },
    );
    return () => controller.abort();
  }, [database, sql, key]);
  return database === null ? [] : rows;
}

/**
 * Wie `useRows`, liest aber nur, solange der Screen vorn ist, und behält dazwischen das letzte Ergebnis.
 * Progress und Explore bleiben nach dem ersten Besuch geladen; so liest nicht jede Änderung mit.
 */
export function useRowsWhile<T>(active: boolean, database: CommonPowerSyncDatabase | null, sql: string): T[] {
  const [rows, setRows] = useState<T[]>([]);
  useEffect(() => {
    if (!active || database === null) {
      return undefined;
    }
    const controller = new AbortController();
    database.watch(sql, [], { onResult: (result) => setRows((result.rows?._array ?? []) as T[]) }, { signal: controller.signal });
    return () => controller.abort();
  }, [active, database, sql]);
  return rows;
}

/**
 * Wie `useRows`, dazu ob das Ergebnis zu dieser Abfrage schon da ist. So zeigt ein Screen beim
 * Wechsel der Parameter weder alte Zeilen noch kurz „nicht gefunden“.
 */
export function useRowsState<T>(
  database: CommonPowerSyncDatabase | null,
  sql: string,
  parameters: readonly unknown[] = [],
): { readonly rows: T[]; readonly loaded: boolean } {
  const [state, setState] = useState<{ readonly query: string; readonly rows: T[] } | null>(null);
  const key = JSON.stringify(parameters);
  const query = `${sql}\u0000${key}`;
  useEffect(() => {
    if (database === null) {
      return undefined;
    }
    const controller = new AbortController();
    database.watch(
      sql,
      JSON.parse(key) as unknown[],
      { onResult: (result) => setState({ query: `${sql}\u0000${key}`, rows: (result.rows?._array ?? []) as T[] }) },
      { signal: controller.signal },
    );
    return () => controller.abort();
  }, [database, sql, key]);
  const current = database !== null && state !== null && state.query === query;
  return { rows: current ? state.rows : [], loaded: current };
}

export interface SyncState {
  readonly connected: boolean;
  readonly connecting: boolean;
  readonly uploading: boolean;
  readonly downloading: boolean;
  readonly hasSynced: boolean;
  readonly lastSyncedAt: Date | null;
  /** Lokale Änderungen, die noch nicht beim Server angekommen sind. */
  readonly pendingUploads: number;
}

const OFFLINE: SyncState = {
  connected: false,
  connecting: false,
  uploading: false,
  downloading: false,
  hasSynced: false,
  lastSyncedAt: null,
  pendingUploads: 0,
};

function stateOf(status: SyncStatus, pendingUploads: number): SyncState {
  return {
    connected: status.connected,
    connecting: status.connecting,
    uploading: status.dataFlowStatus.uploading ?? false,
    downloading: status.dataFlowStatus.downloading ?? false,
    hasSynced: status.hasSynced ?? false,
    lastSyncedAt: status.lastSyncedAt ?? null,
    pendingUploads,
  };
}

/** Verbindungs- und Abgleichstatus samt Zahl der wartenden Änderungen. */
export function useSyncState(database: CommonPowerSyncDatabase | null): SyncState {
  const [state, setState] = useState<SyncState>(() => (database === null ? OFFLINE : stateOf(database.currentStatus, 0)));
  useEffect(() => {
    if (database === null) {
      return undefined;
    }
    let pending = 0;
    let status: SyncStatus = database.currentStatus;
    const publish = () => setState(stateOf(status, pending));
    const unsubscribe = database.registerListener({
      statusChanged: (next) => {
        status = next;
        publish();
      },
    });
    const timer = setInterval(() => {
      void database
        .getUploadQueueStats()
        .then((stats) => {
          if (stats.count !== pending) {
            pending = stats.count;
            publish();
          }
        })
        // Nach dem Abmelden ist die Datenbank geschlossen, bis die Ansicht verschwindet.
        .catch(() => {});
    }, 300);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [database]);
  return database === null ? OFFLINE : state;
}
