import { STORAGE_KEYS, databaseFileName, isDatabaseFileName, type KeyValueStore, type LocalDataAdapters } from './local-data';

/** Was die Adapter von der geöffneten Datenbank brauchen; PowerSync liefert genau das. */
export interface OpenDatabase {
  disconnect(): Promise<void>;
  disconnectAndClear(): Promise<void>;
  close(): Promise<void>;
}

/** Die Speicher des Browsers, die die App berührt; in Tests nachgebildet. */
export interface BrowserStorage {
  readonly indexedDB?: {
    deleteDatabase(name: string): IDBOpenDBRequest;
    databases?(): Promise<readonly { readonly name?: string }[]>;
  };
  readonly caches?: {
    keys(): Promise<readonly string[]>;
    delete(name: string): Promise<boolean>;
  };
}

export interface WebLocalDataOptions {
  /** Die geöffnete Datenbank der Sitzung, falls es eine gibt. */
  readonly database: () => OpenDatabase | null;
  readonly store: KeyValueStore;
  readonly browser: BrowserStorage;
  /** So lange darf das Löschen einer Datenbank warten, die noch ein anderer Tab offen hält. */
  readonly deleteTimeoutMs?: number;
}

/**
 * Löschadapter für das Web (ADR 0012): PowerSync legt die Datenbank im IndexedDB ab, je Konto
 * unter `shinka-<Nutzer-ID>.sqlite`. Die kleinen Werte liegen im localStorage. Einen Schlüssel
 * gibt es im Web im MVP nicht, temporäre Tabellen hält PowerSync dort im Speicher.
 */
export function createWebLocalData(options: WebLocalDataOptions): LocalDataAdapters {
  const timeoutMs = options.deleteTimeoutMs ?? 10_000;
  return {
    'sync-session': async () => {
      await options.database()?.disconnect();
    },
    // LOCAL_ENCRYPTION.web ist `none`: Es gibt keinen Schlüssel, der verschwinden müsste.
    'database-key': async () => {},
    database: async () => {
      const database = options.database();
      if (database !== null) {
        try {
          await database.disconnectAndClear();
          await database.close();
        } catch {
          // Schon geschlossen: Entscheidend ist, dass die Datei gleich verschwindet.
        }
      }
      const owner = await options.store.get(STORAGE_KEYS.localOwner);
      await deleteDatabases(options.browser.indexedDB, owner === null ? [] : [databaseFileName(owner)], timeoutMs);
      await options.store.remove(STORAGE_KEYS.localOwner);
    },
    'device-id': () => options.store.remove(STORAGE_KEYS.deviceId),
    'auth-session': async () => {
      await options.store.remove(STORAGE_KEYS.authSession);
      await options.store.remove(STORAGE_KEYS.authProvider);
    },
    'app-cache': async () => {
      await options.store.remove(STORAGE_KEYS.world);
      await options.store.remove(STORAGE_KEYS.notifications);
      const caches = options.browser.caches;
      if (caches !== undefined) {
        for (const name of await caches.keys()) {
          await caches.delete(name);
        }
      }
    },
    // PowerSync hält temporäre Tabellen im Web im Speicher; mit dem Schließen sind sie fort.
    'temp-files': async () => {},
    'rescue-bundle': () => options.store.remove(STORAGE_KEYS.rescueBundle),
  };
}

async function deleteDatabases(
  indexedDB: BrowserStorage['indexedDB'],
  known: readonly string[],
  timeoutMs: number,
): Promise<void> {
  if (indexedDB === undefined) {
    return;
  }
  const listed = indexedDB.databases === undefined ? [] : await indexedDB.databases();
  const names = new Set([...known, ...listed.map((entry) => entry.name ?? '').filter(isDatabaseFileName)]);
  for (const name of names) {
    await deleteDatabase(indexedDB, name, timeoutMs);
  }
}

function deleteDatabase(indexedDB: NonNullable<BrowserStorage['indexedDB']>, name: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Datenbank ${name} ist noch geöffnet`)), timeoutMs);
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => {
      clearTimeout(timer);
      resolve();
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error ?? new Error(`Datenbank ${name} ließ sich nicht löschen`));
    };
  });
}
