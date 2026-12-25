import { LOCAL_DATA } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS, createNativeLocalData, wipeLocalData, type NativeStorage, type OpenDatabase } from '../src';
import { memoryStore } from './memory-store';

function nativeStorage(calls: string[]): NativeStorage {
  return {
    deleteDatabaseKey: async () => void calls.push('Schlüssel'),
    deleteDatabaseFiles: async () => void calls.push('Datenbankdateien'),
    clearCache: async () => void calls.push('Cache'),
    deleteTempFiles: async () => void calls.push('temporäre Dateien'),
    deleteRescueBundle: async () => void calls.push('Rettungspaket'),
    deleteProviderSession: async () => void calls.push('Sitzung beim Anmeldedienst'),
    cancelNotifications: async () => void calls.push('Benachrichtigungen'),
    clearWidgets: async () => void calls.push('Widgets'),
  };
}

describe('Löschadapter auf iOS und Android', () => {
  it('hat für jeden Eintrag in LOCAL_DATA einen Adapter', () => {
    const adapters = createNativeLocalData({ database: () => null, store: memoryStore(), native: nativeStorage([]) });
    expect(Object.keys(adapters).sort()).toEqual([...LOCAL_DATA].sort());
  });

  it('löscht den Schlüssel vor der Datenbank und lässt danach nichts zurück', async () => {
    const calls: string[] = [];
    const database: OpenDatabase = {
      disconnect: async () => void calls.push('trennen'),
      disconnectAndClear: async () => void calls.push('leeren'),
      close: async () => void calls.push('schließen'),
    };
    const store = memoryStore({
      [STORAGE_KEYS.deviceId]: 'gerät',
      [STORAGE_KEYS.authSession]: '{}',
      [STORAGE_KEYS.localOwner]: 'konto',
      // Die Welt für den Start der App gehört zum Cache und geht mit (ADR 0030), ebenso die Schalter der
      // Benachrichtigungen (ADR 0035).
      [STORAGE_KEYS.world]: 'asa',
      [STORAGE_KEYS.notifications]: '{"reminders":false,"weekly":true}',
    });
    const adapters = createNativeLocalData({ database: () => database, store, native: nativeStorage(calls) });
    const report = await wipeLocalData('sign-out', { adapters, store });
    expect(report.failed).toEqual([]);
    expect(calls).toEqual([
      'trennen',
      'Schlüssel',
      'leeren',
      'schließen',
      'Datenbankdateien',
      'Sitzung beim Anmeldedienst',
      'Cache',
      'Benachrichtigungen',
      'Widgets',
      'temporäre Dateien',
      'Rettungspaket',
    ]);
    expect([...store.values.keys()]).toEqual([]);
  });

  it('löscht die Dateien auch, wenn sich die geöffnete Datenbank ohne Schlüssel nicht mehr leeren lässt', async () => {
    const calls: string[] = [];
    const database: OpenDatabase = {
      disconnect: async () => {},
      disconnectAndClear: async () => {
        throw new Error('file is not a database');
      },
      close: async () => {},
    };
    const adapters = createNativeLocalData({ database: () => database, store: memoryStore(), native: nativeStorage(calls) });
    await adapters.database();
    expect(calls).toEqual(['Datenbankdateien']);
  });
});
