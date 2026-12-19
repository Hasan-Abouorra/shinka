import { compareStamps, parseStamp, type FieldStamp } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import { DeviceClock, createLocalWriter } from '../src';
import { testDatabase } from './sqlite';

const DEVICE = '0193a5b0-7c00-7000-8000-00000000d001';
const OTHER_DEVICE = '0193a5b0-7c00-7000-8000-00000000d002';
const USER = '0193a5b0-7c00-7000-8000-0000000000a1';
const NOW = Date.parse('2026-12-18T09:00:00Z');

function setup() {
  const { database, rows } = testDatabase();
  let ids = 0;
  const clock = new DeviceClock(DEVICE, () => NOW);
  const writer = createLocalWriter({
    database,
    clock,
    userId: USER,
    newId: () => `0193a5b0-7c00-7000-8000-${String(++ids).padStart(12, '0')}`,
    now: () => new Date(NOW),
  });
  return { writer, rows, clock };
}

function versionsOf(row: Record<string, unknown> | undefined): Record<string, FieldStamp> {
  return JSON.parse(String(row?.field_versions)) as Record<string, FieldStamp>;
}

describe('Lokales Schreiben mit Feldstempeln', () => {
  it('legt eine Zeile für das eigene Konto an, mit einem Stempel für alle Felder und JSON als Text', async () => {
    const { writer, rows } = setup();
    const id = await writer.insert('quests', { title: 'Laufen', lens: 'general', payload: { v: 1 }, tags: ['draußen'] });
    const [row] = rows('SELECT * FROM quests');
    expect(row).toMatchObject({ id, user_id: USER, title: 'Laufen', payload: '{"v":1}', tags: '["draußen"]' });
    expect(Object.keys(versionsOf(row))).toEqual(['*']);
    expect(parseStamp(versionsOf(row)['*']!)?.deviceId).toBe(DEVICE);
    expect(row?.created_at).toBe('2026-12-18T09:00:00.000Z');
  });

  it('übernimmt eine vorgegebene ID, damit gerettete Zeilen und Verweise auf sie gleich bleiben', async () => {
    const { writer, rows } = setup();
    const given = '0193a5b0-7c00-7000-8000-0000000000c7';
    await expect(writer.insert('quests', { title: 'Gerettet', lens: 'general' }, { id: given })).resolves.toBe(given);
    expect(rows('SELECT id, user_id, title FROM quests')).toEqual([{ id: given, user_id: USER, title: 'Gerettet' }]);
  });

  it('stempelt beim Ändern nur die geänderten Felder neu, eine Feldgruppe unter ihrem Namen', async () => {
    const { writer, rows } = setup();
    const id = await writer.insert('quests', { title: 'Laufen', lens: 'general', payload: { v: 1 } });
    const created = versionsOf(rows('SELECT * FROM quests')[0])['*']!;
    await writer.update('quests', id, { title: 'Laufen, 5 km' });
    await writer.update('quests', id, { due_on: '2026-12-24' });
    const [row] = rows('SELECT * FROM quests');
    const versions = versionsOf(row);
    expect(row?.title).toBe('Laufen, 5 km');
    expect(Object.keys(versions).sort()).toEqual(['*', 'due', 'title']);
    expect(versions['*']).toBe(created);
    expect(compareStamps(versions.title!, created)).toBeGreaterThan(0);
    expect(compareStamps(versions.due!, versions.title!)).toBeGreaterThan(0);
  });

  it('zieht die Uhr an fremden Stempeln der Zeile nach, auch wenn die eigene Uhr nachgeht', async () => {
    const { database, sqlite, rows } = testDatabase();
    const clock = new DeviceClock(DEVICE, () => NOW);
    const writer = createLocalWriter({ database, clock, userId: USER, newId: () => '0193a5b0-7c00-7000-8000-000000000001' });
    const id = await writer.insert('quests', { title: 'Laufen', lens: 'general', payload: { v: 1 } });
    // Ein anderes Gerät hat den Titel mit einer Minute Vorsprung gestempelt, und der Sync hat das gebracht.
    const future = `${String(NOW + 60_000).padStart(15, '0')}-00003-${OTHER_DEVICE}` as FieldStamp;
    const synced = { ...versionsOf(rows('SELECT field_versions FROM quests')[0]), title: future };
    sqlite.prepare('UPDATE quests SET field_versions = ?').run(JSON.stringify(synced));
    await writer.update('quests', id, { status: 'done' });
    const after = versionsOf(rows('SELECT field_versions FROM quests')[0]);
    expect(after.title).toBe(future);
    expect(compareStamps(after.status!, future)).toBeGreaterThan(0);
  });

  it('übersetzt Wahrheitswerte in 0 und 1 und lässt anfügende Tabellen ohne Stempel', async () => {
    const { writer, rows } = setup();
    const quest = await writer.insert('quests', { title: 'Q', lens: 'general', payload: { v: 1 } });
    await writer.insert('quest_items', { quest_id: quest, kind: 'step', position: 0, done: true, payload: { v: 1 } });
    await writer.insert('events', { type: 'focus.session_completed', occurred_at: '2026-12-18T09:00:00Z', local_day: '2026-12-18', payload: { v: 1 } });
    expect(rows('SELECT done FROM quest_items')[0]?.done).toBe(1);
    expect(rows('SELECT * FROM events')[0]).toMatchObject({ user_id: USER, payload: '{"v":1}' });
    expect(rows('SELECT * FROM events')[0]).not.toHaveProperty('field_versions');
  });

  it('löscht Zeilen und lehnt unbekannte Spalten, Serverspalten und Server-Tabellen ab', async () => {
    const { writer, rows } = setup();
    const id = await writer.insert('notes', { body: 'Notiz' });
    await expect(writer.update('notes', id, { user_id: 'fremd' })).rejects.toThrow(TypeError);
    await expect(writer.update('notes', id, { gibtsnicht: 1 })).rejects.toThrow(TypeError);
    await expect(writer.insert('tombstones', {})).rejects.toThrow(TypeError);
    await expect(writer.update('events', id, { type: 'x' })).rejects.toThrow(TypeError);
    await expect(writer.update('notes', '0193a5b0-7c00-7000-8000-00000000ffff', { body: 'x' })).rejects.toThrow(RangeError);
    await writer.remove('notes', id);
    expect(rows('SELECT * FROM notes')).toEqual([]);
  });
});
