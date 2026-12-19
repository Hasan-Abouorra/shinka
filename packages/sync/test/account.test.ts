import type { CrudEntry } from '@powersync/common';
import { LOCAL_DATA, type LocalData } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
  createChangeSet,
  rescueAndWipe,
  rescueStoreIn,
  signOutAndWipe,
  waitForUploads,
  type CrudReader,
  type LocalDataAdapters,
} from '../src';
import { memoryStore } from './memory-store';

const USER = '0193a5b0-7c00-7000-8000-0000000000a1';
const DEVICE = '0193a5b0-7c00-7000-8000-00000000d001';
const NOW = new Date('2026-12-19T09:00:00Z');

function adapters(during: (item: LocalData) => void = () => {}) {
  const calls: LocalData[] = [];
  const result = Object.fromEntries(
    LOCAL_DATA.map((item) => [
      item,
      async () => {
        calls.push(item);
        during(item);
      },
    ]),
  ) as unknown as LocalDataAdapters;
  return { adapters: result, calls };
}

function queue(entries: Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData'>[]): CrudReader {
  return {
    getCrudBatch: async () => (entries.length === 0 ? null : { crud: entries as CrudEntry[] }),
    getOptional: async () => null,
  };
}

describe('Warten auf den Upload', () => {
  it('liefert 0, sobald die Queue leer ist, und sonst den Rest nach Ablauf der Zeit', async () => {
    const counts = [2, 1, 0];
    const emptied = await waitForUploads({ getUploadQueueStats: async () => ({ count: counts.shift() ?? 0 }) }, { sleep: async () => {} });
    expect(emptied).toBe(0);

    let clock = 0;
    const stuck = await waitForUploads(
      { getUploadQueueStats: async () => ({ count: 3 }) },
      { timeoutMs: 1_000, intervalMs: 250, now: () => clock, sleep: async (ms) => void (clock += ms) },
    );
    expect(stuck).toBe(3);
    expect(clock).toBe(1_000);
  });
});

describe('Abmelden', () => {
  it('meldet das Gerät beim Server ab und löscht danach alle lokalen Daten', async () => {
    const order: string[] = [];
    const store = memoryStore();
    const local = adapters((item) => order.push(item));
    const report = await signOutAndWipe({
      reason: 'sign-out',
      api: { signOutDevice: async (deviceId) => void order.push(`server:${deviceId}`) },
      deviceId: DEVICE,
      endProviderSession: async () => void order.push('anmeldedienst'),
      adapters: local.adapters,
      store,
    });
    expect(order).toEqual([`server:${DEVICE}`, 'anmeldedienst', ...LOCAL_DATA]);
    expect(report).toEqual({ serverSignedOut: true, erase: { erased: [...LOCAL_DATA], failed: [] } });
  });

  it('löscht ohne Netz trotzdem und sagt, dass der Server nichts erfahren hat', async () => {
    const local = adapters();
    const report = await signOutAndWipe({
      reason: 'account-switch',
      api: {
        signOutDevice: async () => {
          throw new TypeError('Failed to fetch');
        },
      },
      deviceId: DEVICE,
      endProviderSession: async () => {
        throw new TypeError('Failed to fetch');
      },
      adapters: local.adapters,
      store: memoryStore(),
    });
    expect(report.serverSignedOut).toBe(false);
    expect(local.calls).toEqual([...LOCAL_DATA]);
  });
});

describe('Vom Server abgemeldetes Gerät', () => {
  const unsent = [
    { op: 'PUT', table: 'quests', id: '0193a5b0-7c00-7000-8000-0000000000b1', opData: { title: 'Ungesendet', lens: 'general' } },
  ] as Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData'>[];

  it('sichert Ungesendetes, bevor es löscht, und behält nur das Rettungspaket', async () => {
    const store = memoryStore();
    const savedBeforeWipe: boolean[] = [];
    const local = adapters(() => savedBeforeWipe.push(store.values.has(STORAGE_KEYS.rescueBundle)));
    const report = await rescueAndWipe({
      database: queue(unsent),
      userId: USER,
      deviceId: DEVICE,
      rescue: rescueStoreIn(store),
      adapters: local.adapters,
      store,
      now: () => NOW,
    });
    expect(report.rescued).toBe(1);
    expect(savedBeforeWipe.every(Boolean)).toBe(true);
    expect(local.calls).toEqual(LOCAL_DATA.filter((item) => item !== 'rescue-bundle'));
    await expect(rescueStoreIn(store).load()).resolves.toMatchObject({
      userId: USER,
      deviceId: DEVICE,
      changes: [{ op: 'PUT', table: 'quests', data: { title: 'Ungesendet', lens: 'general' } }],
    });
  });

  it('hängt an ein älteres Paket desselben Kontos an und legt ohne Ungesendetes keins an', async () => {
    const store = memoryStore();
    const rescue = rescueStoreIn(store);
    await rescue.save(createChangeSet({ userId: USER, deviceId: 'alt', now: NOW }, [{ op: 'DELETE', table: 'notes', id: 'n1' }]));
    await rescueAndWipe({ database: queue(unsent), userId: USER, deviceId: DEVICE, rescue, adapters: adapters().adapters, store });
    expect((await rescue.load())?.changes.map((change) => change.op)).toEqual(['DELETE', 'PUT']);

    const empty = memoryStore();
    const report = await rescueAndWipe({
      database: queue([]),
      userId: USER,
      deviceId: DEVICE,
      rescue: rescueStoreIn(empty),
      adapters: adapters().adapters,
      store: empty,
    });
    expect(report.rescued).toBe(0);
    expect(empty.values.has(STORAGE_KEYS.rescueBundle)).toBe(false);
  });
});
