import { LOCAL_DATA } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS, createWebLocalData, databaseFileName, wipeLocalData, type BrowserStorage, type OpenDatabase } from '../src';
import { memoryStore } from './memory-store';

const USER = '0193a5b0-7c00-7000-8000-0000000000a1';
const OLD = '0193a5b0-7c00-7000-8000-0000000000a0';

/** IndexedDB, das sofort löscht oder, wie bei einem anderen offenen Tab, nie antwortet. */
function fakeIndexedDB(names: string[], { blocked = false } = {}) {
  const deleted: string[] = [];
  const indexedDB: NonNullable<BrowserStorage['indexedDB']> = {
    databases: async () => names.map((name) => ({ name })),
    deleteDatabase(name) {
      const request = {} as IDBOpenDBRequest;
      if (!blocked) {
        setTimeout(() => {
          deleted.push(name);
          names.splice(names.indexOf(name), 1);
          request.onsuccess?.(new Event('success'));
        });
      }
      return request;
    },
  };
  return { indexedDB, deleted };
}

function openDatabase() {
  const calls: string[] = [];
  const database: OpenDatabase = {
    disconnect: async () => void calls.push('disconnect'),
    disconnectAndClear: async () => void calls.push('disconnectAndClear'),
    close: async () => void calls.push('close'),
  };
  return { database, calls };
}

describe('Löschadapter im Web', () => {
  it('hat für jeden Eintrag in LOCAL_DATA einen Adapter', () => {
    const adapters = createWebLocalData({ database: () => null, store: memoryStore(), browser: {} });
    expect(Object.keys(adapters).sort()).toEqual([...LOCAL_DATA].sort());
  });

  it('leert und schließt die Datenbank und löscht jede Datenbankdatei, auch die eines früheren Kontos', async () => {
    const store = memoryStore({ [STORAGE_KEYS.localOwner]: USER });
    const { indexedDB, deleted } = fakeIndexedDB([databaseFileName(USER), databaseFileName(OLD), 'fremde-bibliothek']);
    const { database, calls } = openDatabase();
    const adapters = createWebLocalData({ database: () => database, store, browser: { indexedDB } });
    await adapters.database();
    expect(calls).toEqual(['disconnectAndClear', 'close']);
    expect(deleted.sort()).toEqual([databaseFileName(OLD), databaseFileName(USER)].sort());
    expect(store.values.has(STORAGE_KEYS.localOwner)).toBe(false);
  });

  it('gibt nach einer Weile auf, wenn ein anderer Tab die Datenbank offen hält', async () => {
    const { indexedDB } = fakeIndexedDB([databaseFileName(USER)], { blocked: true });
    const adapters = createWebLocalData({ database: () => null, store: memoryStore(), browser: { indexedDB }, deleteTimeoutMs: 20 });
    await expect(adapters.database()).rejects.toThrow('noch geöffnet');
  });

  it('lässt nach dem Abmelden keinen Wert, keine Datei und keinen Cache der App zurück', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.deviceId]: 'gerät',
      [STORAGE_KEYS.authSession]: '{"userId":"…"}',
      [STORAGE_KEYS.authProvider]: '{"refresh_token":"…"}',
      [STORAGE_KEYS.localOwner]: USER,
      [STORAGE_KEYS.rescueBundle]: '{}',
      // Die Welt für den Start der App gehört zum Cache und geht mit (ADR 0030), ebenso die Schalter der
      // Benachrichtigungen (ADR 0035).
      [STORAGE_KEYS.world]: 'sumi',
      [STORAGE_KEYS.notifications]: '{"reminders":true,"weekly":false}',
    });
    const { indexedDB } = fakeIndexedDB([databaseFileName(USER)]);
    const cacheNames = ['bilder'];
    const caches: NonNullable<BrowserStorage['caches']> = {
      keys: async () => [...cacheNames],
      delete: async (name) => cacheNames.splice(cacheNames.indexOf(name), 1).length === 1,
    };
    const { database, calls } = openDatabase();
    const adapters = createWebLocalData({ database: () => database, store, browser: { indexedDB, caches } });
    const report = await wipeLocalData('sign-out', { adapters, store });

    expect(report.failed).toEqual([]);
    expect(calls).toEqual(['disconnect', 'disconnectAndClear', 'close']);
    expect([...store.values.keys()]).toEqual([]);
    expect(await indexedDB.databases?.()).toEqual([]);
    expect(cacheNames).toEqual([]);
  });
});
