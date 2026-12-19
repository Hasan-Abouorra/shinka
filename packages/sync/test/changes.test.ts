import type { CrudEntry } from '@powersync/common';
import { describe, expect, it } from 'vitest';
import {
  CHANGE_SET_FORMAT,
  DeviceClock,
  STORAGE_KEYS,
  applyChangeSet,
  changeSetFileName,
  createChangeSet,
  createLocalWriter,
  parseChangeSet,
  readUnsentChanges,
  rescueStoreIn,
  type CrudReader,
} from '../src';
import { memoryStore } from './memory-store';
import { testDatabase } from './sqlite';

const USER = '0193a5b0-7c00-7000-8000-0000000000a1';
const DEVICE = '0193a5b0-7c00-7000-8000-00000000d001';
const NOW = new Date('2026-12-19T09:30:15Z');
const STAMP = '001796749200000-00000-0193a5b0-7c00-7000-8000-00000000d001';
const id = (n: number) => `0193a5b0-7c00-7000-8000-${String(n).padStart(12, '0')}`;

function crud(entries: Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData'>[], rows: Record<string, Record<string, unknown>> = {}): CrudReader {
  return {
    getCrudBatch: async () => (entries.length === 0 ? null : { crud: entries as CrudEntry[] }),
    getOptional: async <T>(_sql: string, parameters?: unknown[]) => (rows[String(parameters?.[0])] as T | undefined) ?? null,
  };
}

describe('Ungesendete Änderungen', () => {
  it('liest die ganze Upload-Queue in der Form eines Uploads, ohne etwas zu entfernen', async () => {
    const database = crud(
      [
        { op: 'PUT', table: 'quests', id: id(1), opData: { title: 'Neu', lens: 'general', field_versions: `{"*":"${STAMP}"}` } },
        { op: 'PATCH', table: 'quests', id: id(2), opData: { due_on: '2026-12-24' } },
        { op: 'DELETE', table: 'notes', id: id(3) },
      ] as Pick<CrudEntry, 'op' | 'table' | 'id' | 'opData'>[],
      { [id(2)]: { due_on: '2026-12-24', due_at: null, due_tz: 'Europe/Berlin', field_versions: `{"due":"${STAMP}"}` } },
    );
    await expect(readUnsentChanges(database)).resolves.toEqual([
      { op: 'PUT', table: 'quests', id: id(1), data: { title: 'Neu', lens: 'general', field_versions: { '*': STAMP } } },
      {
        op: 'PATCH',
        table: 'quests',
        id: id(2),
        data: { due_on: '2026-12-24', due_at: null, due_tz: 'Europe/Berlin', field_versions: { due: STAMP } },
      },
      { op: 'DELETE', table: 'notes', id: id(3) },
    ]);
    await expect(readUnsentChanges(crud([]))).resolves.toEqual([]);
  });

  it('schreibt und liest eine Datei mit Konto, Gerät und Zeitpunkt; was nicht passt, gilt als fehlend', () => {
    const set = createChangeSet({ userId: USER, deviceId: DEVICE, now: NOW }, [{ op: 'DELETE', table: 'notes', id: id(3) }]);
    expect(set).toMatchObject({ format: CHANGE_SET_FORMAT, version: 1, userId: USER, createdAt: '2026-12-19T09:30:15.000Z' });
    expect(parseChangeSet(JSON.stringify(set))).toEqual(set);
    expect(changeSetFileName(set)).toBe('shinka-ungesendet-2026-12-19T09-30-15.json');
    for (const broken of [
      '{kaputt',
      JSON.stringify({ ...set, format: 'etwas-anderes' }),
      JSON.stringify({ ...set, version: 2 }),
      JSON.stringify({ ...set, changes: [{ op: 'MERGE', table: 'notes', id: id(3) }] }),
      JSON.stringify({ ...set, userId: 7 }),
    ]) {
      expect(parseChangeSet(broken)).toBeNull();
    }
  });

  it('legt das Rettungspaket als kleinen Wert ab und entfernt ein unlesbares', async () => {
    const store = memoryStore();
    const rescue = rescueStoreIn(store);
    const set = createChangeSet({ userId: USER, deviceId: DEVICE, now: NOW }, []);
    await rescue.save(set);
    await expect(rescue.load()).resolves.toEqual(set);
    await rescue.remove();
    await expect(rescue.load()).resolves.toBeNull();

    store.values.set(STORAGE_KEYS.rescueBundle, '{halb');
    await expect(rescue.load()).resolves.toBeNull();
    expect(store.values.has(STORAGE_KEYS.rescueBundle)).toBe(false);
  });
});

describe('Gerettete Änderungen übernehmen', () => {
  function setup() {
    const { database, sqlite, rows } = testDatabase();
    let next = 100;
    const writer = createLocalWriter({
      database,
      clock: new DeviceClock(DEVICE, () => NOW.getTime()),
      userId: USER,
      newId: () => id(++next),
      now: () => NOW,
    });
    const reader = {
      getOptional: async <T>(sql: string, parameters: unknown[] = []) =>
        (sqlite.prepare(sql).get(...(parameters as never[])) as T | undefined) ?? null,
    };
    return { writer, reader, rows };
  }

  it('übernimmt neue Zeilen mit ihrer ID und Änderungen mit frischem Stempel; Fehlendes wird gezählt', async () => {
    const { writer, reader, rows } = setup();
    const existing = await writer.insert('quests', { title: 'Alt', lens: 'general' });
    const note = await writer.insert('notes', { body: 'weg damit' });
    const event = await writer.insert('events', { type: 'quest_done', occurred_at: '2026-12-18T10:00:00Z', local_day: '2026-12-18' });
    const set = createChangeSet({ userId: USER, deviceId: DEVICE, now: NOW }, [
      { op: 'PUT', table: 'quests', id: id(7), data: { title: 'Gerettet', lens: 'general', user_id: 'fremd', field_versions: { '*': STAMP } } },
      { op: 'PATCH', table: 'quests', id: existing, data: { title: 'Neu', field_versions: { title: STAMP } } },
      { op: 'PATCH', table: 'quests', id: id(8), data: { title: 'Gibt es nicht mehr' } },
      { op: 'DELETE', table: 'notes', id: note },
      { op: 'PUT', table: 'events', id: event, data: { type: 'quest_done' } },
      { op: 'PUT', table: 'tombstones', id: id(9), data: {} },
    ]);

    await expect(applyChangeSet(set, { writer, database: reader })).resolves.toEqual({ applied: 3, skipped: 3 });
    expect(rows('SELECT id, user_id, title FROM quests ORDER BY id')).toEqual([
      { id: id(7), user_id: USER, title: 'Gerettet' },
      { id: existing, user_id: USER, title: 'Neu' },
    ]);
    const versions = JSON.parse(String(rows(`SELECT field_versions FROM quests WHERE id = '${existing}'`)[0]?.field_versions)) as Record<string, string>;
    expect(versions.title).not.toBe(STAMP);
    expect(rows('SELECT id FROM notes')).toEqual([]);
    expect(rows('SELECT id FROM events')).toEqual([{ id: event }]);
  });
});
