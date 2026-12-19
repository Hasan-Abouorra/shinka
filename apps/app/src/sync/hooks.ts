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
