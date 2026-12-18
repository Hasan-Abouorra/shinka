import { createWebLocalData, type LocalDataAdapters, type OpenDatabase } from '@shinka/sync';
import { keyValueStore } from './storage';

/**
 * Löschadapter für alles, was die App im Browser ablegt (ADR 0012). Solange die Seite läuft,
 * halten die Worker von PowerSync die Datenbank oft offen; dann wartet das Löschen nur kurz, und
 * nach dem Neuladen gelingt es (`restart.web.ts`).
 */
export function localDataAdapters(database: () => OpenDatabase | null): LocalDataAdapters {
  return createWebLocalData({
    database,
    store: keyValueStore,
    deleteTimeoutMs: database() === null ? 10_000 : 2_000,
    browser: {
      indexedDB: typeof globalThis.indexedDB === 'undefined' ? undefined : globalThis.indexedDB,
      caches: typeof globalThis.caches === 'undefined' ? undefined : globalThis.caches,
    },
  });
}
