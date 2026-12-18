import { LOCAL_DATA, type LocalData } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
  claimLocalData,
  createChangeSet,
  eraseLocalData,
  rescueStoreIn,
  resumePendingWipe,
  wipeLocalData,
  type LocalDataAdapters,
} from '../src';
import { memoryStore } from './memory-store';

const USER = '0193a5b0-7c00-7000-8000-0000000000a1';
const OTHER = '0193a5b0-7c00-7000-8000-0000000000a2';
const NOW = new Date('2026-12-19T09:00:00Z');

function recordingAdapters(fail: readonly LocalData[] = [], during?: (item: LocalData) => void) {
  const calls: LocalData[] = [];
  const adapters = Object.fromEntries(
    LOCAL_DATA.map((item) => [
      item,
      async () => {
        calls.push(item);
        during?.(item);
        if (fail.includes(item)) {
          throw new Error(`${item} scheitert`);
        }
      },
    ]),
  ) as unknown as LocalDataAdapters;
  return { adapters, calls };
}

describe('Löschen der lokalen Daten', () => {
  it('geht in der Reihenfolge von LOCAL_DATA vor und macht nach einem Fehler mit dem Rest weiter', async () => {
    const { adapters, calls } = recordingAdapters(['database-key']);
    const report = await eraseLocalData(['database', 'sync-session', 'database-key', 'device-id'], adapters);
    expect(calls).toEqual(['sync-session', 'database-key', 'database', 'device-id']);
    expect(report).toEqual({ erased: ['sync-session', 'database', 'device-id'], failed: ['database-key'] });
  });

  it('hält das Löschen in einem Vermerk fest, der erst verschwindet, wenn nichts mehr fehlt', async () => {
    const store = memoryStore();
    const seen: boolean[] = [];
    const { adapters, calls } = recordingAdapters([], () => seen.push(store.values.has(STORAGE_KEYS.wipePending)));
    const report = await wipeLocalData('sign-out', { adapters, store, now: () => NOW });
    expect(calls).toEqual([...LOCAL_DATA]);
    expect(seen.every(Boolean)).toBe(true);
    expect(report.failed).toEqual([]);
    expect(store.values.has(STORAGE_KEYS.wipePending)).toBe(false);

    const failing = recordingAdapters(['database']);
    await wipeLocalData('account-switch', { adapters: failing.adapters, store, now: () => NOW });
    expect(JSON.parse(store.values.get(STORAGE_KEYS.wipePending)!)).toEqual({
      reason: 'account-switch',
      startedAt: '2026-12-19T09:00:00.000Z',
    });
  });

  it('behält bei einem vom Server abgemeldeten Gerät nur das Rettungspaket', async () => {
    const { adapters, calls } = recordingAdapters();
    await wipeLocalData('device-revoked', { adapters, store: memoryStore() });
    expect(calls).toEqual(LOCAL_DATA.filter((item) => item !== 'rescue-bundle'));
  });

  it('setzt ein abgebrochenes Löschen fort; ein unlesbarer Vermerk behält das Rettungspaket', async () => {
    const nothing = recordingAdapters();
    await expect(resumePendingWipe({ adapters: nothing.adapters, store: memoryStore() })).resolves.toBeNull();
    expect(nothing.calls).toEqual([]);

    const store = memoryStore({ [STORAGE_KEYS.wipePending]: JSON.stringify({ reason: 'sign-out' }) });
    const resumed = recordingAdapters();
    await expect(resumePendingWipe({ adapters: resumed.adapters, store })).resolves.toEqual({
      reason: 'sign-out',
      erase: { erased: [...LOCAL_DATA], failed: [] },
    });
    expect(resumed.calls).toEqual([...LOCAL_DATA]);
    expect(store.values.has(STORAGE_KEYS.wipePending)).toBe(false);

    const broken = recordingAdapters();
    const resumedBroken = await resumePendingWipe({
      adapters: broken.adapters,
      store: memoryStore({ [STORAGE_KEYS.wipePending]: '{kaputt' }),
    });
    expect(resumedBroken?.reason).toBe('device-revoked');
    expect(broken.calls).not.toContain('rescue-bundle');
  });
});

describe('Lokale Daten gehören einem Konto', () => {
  it('löscht vor dem Öffnen alles eines anderen Kontos, nur die neue Sitzung bleibt', async () => {
    const store = memoryStore({ [STORAGE_KEYS.localOwner]: OTHER });
    const { adapters, calls } = recordingAdapters();
    await expect(claimLocalData(USER, { adapters, store, rescue: rescueStoreIn(store) })).resolves.toEqual({ wiped: true });
    expect(calls).toEqual(LOCAL_DATA.filter((item) => item !== 'auth-session'));
    expect(store.values.get(STORAGE_KEYS.localOwner)).toBe(USER);
  });

  it('lässt die Daten desselben Kontos und eines neuen Geräts unberührt', async () => {
    for (const owner of [USER, null]) {
      const store = memoryStore(owner === null ? {} : { [STORAGE_KEYS.localOwner]: owner });
      const { adapters, calls } = recordingAdapters();
      await expect(claimLocalData(USER, { adapters, store, rescue: rescueStoreIn(store) })).resolves.toEqual({ wiped: false });
      expect(calls).toEqual([]);
      expect(store.values.get(STORAGE_KEYS.localOwner)).toBe(USER);
    }
  });

  it('bietet ein Rettungspaket nur dem eigenen Konto an und entfernt das eines anderen', async () => {
    const own = createChangeSet({ userId: USER, deviceId: 'd1', now: NOW }, []);
    const store = memoryStore({ [STORAGE_KEYS.rescueBundle]: JSON.stringify(own) });
    const kept = recordingAdapters();
    await claimLocalData(USER, { adapters: kept.adapters, store, rescue: rescueStoreIn(store) });
    expect(kept.calls).toEqual([]);

    const foreign = recordingAdapters();
    await claimLocalData(OTHER, { adapters: foreign.adapters, store, rescue: rescueStoreIn(store) });
    expect(foreign.calls).toContain('rescue-bundle');
  });

  it('bricht ab, wenn sich die Daten des anderen Kontos nicht entfernen lassen', async () => {
    const store = memoryStore({ [STORAGE_KEYS.localOwner]: OTHER });
    const { adapters } = recordingAdapters(['database']);
    await expect(claimLocalData(USER, { adapters, store, rescue: rescueStoreIn(store) })).rejects.toThrow('database');
    expect(store.values.get(STORAGE_KEYS.localOwner)).toBe(OTHER);
  });
});
