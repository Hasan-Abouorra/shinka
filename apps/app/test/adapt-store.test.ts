import { describe, expect, it } from 'vitest';
import { columnsOf, isSyncedTable, type LocalWriter } from '@shinka/sync';
import { groupAdaptations, type AdaptationRow } from '../src/adapt/adapt';
import {
  ADAPTATIONS,
  applyAdaptation,
  declineAdaptation,
  loadAdaptations,
  pinAdaptation,
  resetAdaptations,
  runAdaptations,
  undoAdaptation,
  type AdaptStore,
} from '../src/adapt/store';

type Row = Record<string, unknown>;

function uuidAt(day: string, n = 0): string {
  const hex = (Date.parse(`${day}T09:00:00Z`) + n).toString(16).padStart(12, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7000-8000-${String(n).padStart(12, '0')}`;
}

/** Spalten der lokalen Tabelle; eine Abfrage oder Zeile mit einer anderen Spalte ist ein Fehler, wie in SQLite. */
function requireColumns(table: string, names: readonly string[]): void {
  if (!isSyncedTable(table)) {
    throw new Error(`Keine lokale Tabelle: ${table}`);
  }
  const known = new Set(['id', ...Object.keys(columnsOf(table))]);
  const unknown = names.filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(`no such column in ${table}: ${unknown.join(', ')}`);
  }
}

/** Lokale Datenbank im Speicher für die Abfragen der Anpassungen; Objekte speichert sie als JSON wie PowerSync. */
function fakeStore(tables: Record<string, Row[]>) {
  const writes: unknown[][] = [];
  let next = 0;
  const stored = (value: unknown) => (typeof value === 'object' && value !== null ? JSON.stringify(value) : typeof value === 'boolean' ? Number(value) : value);
  const writer = {
    async insert(table: string, values: Row) {
      requireColumns(table, Object.keys(values));
      next += 1;
      const id = uuidAt('2026-12-25', 100 + next);
      writes.push(['insert', table, values]);
      (tables[table] ??= []).push({ id, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, stored(value)])) });
      return id;
    },
    async update(table: string, id: string, changes: Row) {
      requireColumns(table, Object.keys(changes));
      writes.push(['update', table, id, changes]);
      const row = (tables[table] ?? []).find((candidate) => candidate.id === id);
      if (row === undefined) {
        throw new Error(`Keine Zeile ${id} in ${table}`);
      }
      Object.assign(row, Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, stored(value)])));
    },
  } as unknown as LocalWriter;
  const database = {
    async getAll<T>(sql: string, parameters: unknown[] = []): Promise<T[]> {
      const match = /^SELECT (.+) FROM (\w+)(?: WHERE (\w+) = \?)?$/.exec(sql);
      if (match === null) {
        throw new Error(`Unbekannte Abfrage: ${sql}`);
      }
      const [, columns, table, filter] = match as unknown as [string, string, string, string | undefined];
      const names = columns.split(',').map((name) => name.trim());
      requireColumns(table, [...names, ...(filter === undefined ? [] : [filter])]);
      const rows = (tables[table] ?? []).filter((row) => filter === undefined || row[filter] === parameters[0]);
      return rows.map((row) => Object.fromEntries(names.map((name) => [name, row[name] ?? null])) as T);
    },
  };
  const store: AdaptStore = { writer, database };
  return { store, tables, writes };
}

const CONTEXT = { userId: 'u1', today: '2026-12-25', timeZone: 'Europe/Berlin', now: '2026-12-25T08:00:00.000Z' };

function event(id: string, type: string, day: string, payload: Row, dedupKey: string | null = null): Row {
  return { id, type, occurred_at: `${day}T12:00:00Z`, local_day: day, dedup_key: dedupKey, payload: JSON.stringify({ v: 1, ...payload }) };
}

/** Mobility in drei Wochen angelegt, Japanisch an fünf Tagen geübt und das Ziel nie erreicht, Daten seit November. */
function account(mode: string | null): Record<string, Row[]> {
  const days = ['2026-12-18', '2026-12-19', '2026-12-21', '2026-12-23', '2026-12-24'];
  return {
    profiles: [{ id: 'u1', adaptation_mode: mode }],
    quests: [
      { id: uuidAt('2026-12-01', 1), title: 'Mobility', status: 'done', recurrence_rule: null, due_on: null, due_at: null },
      { id: uuidAt('2026-12-08', 2), title: 'Mobility', status: 'done', recurrence_rule: null, due_on: null, due_at: null },
      { id: uuidAt('2026-12-22', 3), title: 'Mobility', status: 'open', recurrence_rule: null, due_on: null, due_at: null },
    ],
    languages: [{ id: 'lang-ja', name: 'Japanisch', new_cards_per_day: 6, daily_quest_id: 'q-ja' }],
    cards: [{ id: 'c1', entry_id: 'v1' }],
    vocab_entries: [{ id: 'v1', language_id: 'lang-ja' }],
    events: [
      event('e0', 'quest.completed', '2026-11-20', { questId: 'q-alt', occurrence: 'once' }, 'quest.completed:q-alt:once'),
      ...days.map((day, index) => event(`e${index + 1}`, 'language.card_reviewed', day, { cardId: 'c1', rating: 3 })),
    ],
    adaptations: [],
  };
}

const MOBILITY = uuidAt('2026-12-22', 3);

describe('Durchlauf der Regeln', () => {
  it('legt bei „Nur vorschlagen“ Vorschläge an und ändert sonst nichts', async () => {
    const { store, tables, writes } = fakeStore(account(null));
    const created = await runAdaptations(store, CONTEXT);
    expect(created.map((candidate) => candidate.target)).toEqual([MOBILITY, 'lang-ja']);
    expect(writes.filter((write) => write[0] === 'update')).toEqual([]);
    const log = await loadAdaptations(store);
    expect(log.map((entry) => [entry.rule, entry.status, entry.decidedAt])).toEqual([
      ['language.daily_goal', 'suggested', null],
      ['quest.recurring_pattern', 'suggested', null],
    ]);
    expect(tables.quests![2]!.recurrence_rule).toBeNull();
    // Ein zweiter Durchlauf am selben Tag findet nichts Neues.
    expect(await runAdaptations(store, CONTEXT)).toEqual([]);
  });

  it('übernimmt bei „Automatisch mit Hinweis“ sofort und vermerkt es als aktiv', async () => {
    const { store, tables } = fakeStore(account('hint'));
    await runAdaptations(store, CONTEXT);
    expect([tables.quests![2]!.recurrence_rule, tables.quests![2]!.due_on]).toEqual(['FREQ=WEEKLY;BYDAY=TU', '2026-12-29']);
    expect(tables.languages![0]!.new_cards_per_day).toBe(4);
    const log = await loadAdaptations(store);
    expect(log.map((entry) => [entry.status, entry.decidedAt])).toEqual([
      ['active', CONTEXT.now],
      ['active', CONTEXT.now],
    ]);
  });

  it('läuft bei „Aus“ nicht', async () => {
    const { store, writes } = fakeStore(account('off'));
    expect(await runAdaptations(store, CONTEXT)).toEqual([]);
    expect(writes).toEqual([]);
  });
});

async function suggested(mode: string | null = null) {
  const fake = fakeStore(account(mode));
  await runAdaptations(fake.store, CONTEXT);
  const log = await loadAdaptations(fake.store);
  const language = log.find((entry) => entry.rule === 'language.daily_goal')!;
  const quest = log.find((entry) => entry.rule === 'quest.recurring_pattern')!;
  return { ...fake, language, quest };
}

const LATER = '2026-12-26T09:00:00.000Z';

describe('Entscheiden', () => {
  it('Übernehmen schreibt den neuen Wert und merkt sich den Wert direkt davor', async () => {
    const { store, tables, language } = await suggested();
    tables.languages![0]!.new_cards_per_day = 5;
    expect(await applyAdaptation(store, language, LATER)).toBe('applied');
    expect(tables.languages![0]!.new_cards_per_day).toBe(4);
    const [entry] = (await loadAdaptations(store)).filter((candidate) => candidate.rule === 'language.daily_goal');
    expect([entry?.status, entry?.decidedAt, entry?.change]).toEqual([
      'active',
      LATER,
      { table: 'languages', fields: { new_cards_per_day: { before: 5, after: 4 } } },
    ]);
  });

  it('Übernehmen lässt alles, wenn es das Ziel nicht mehr gibt', async () => {
    const { store, tables, quest, writes } = await suggested();
    tables.quests = tables.quests!.filter((row) => row.id !== MOBILITY);
    const before = writes.length;
    expect(await applyAdaptation(store, quest, LATER)).toBe('missing');
    expect(writes.length).toBe(before);
  });

  it('Ablehnen ändert nur den Eintrag', async () => {
    const { store, tables, language } = await suggested();
    await declineAdaptation(store, language, LATER);
    expect(tables.languages![0]!.new_cards_per_day).toBe(6);
    expect((await loadAdaptations(store)).find((entry) => entry.rule === 'language.daily_goal')?.status).toBe('declined');
  });

  it('Rückgängig stellt her, solange die neuen Werte stehen, und lässt eigene Änderungen', async () => {
    const { store, tables } = await suggested('hint');
    let log = await loadAdaptations(store);
    tables.quests![2]!.due_on = '2027-01-05';
    expect(await undoAdaptation(store, log.find((entry) => entry.rule === 'quest.recurring_pattern')!, LATER)).toBe('kept');
    expect(await undoAdaptation(store, log.find((entry) => entry.rule === 'language.daily_goal')!, LATER)).toBe('restored');
    expect([tables.quests![2]!.recurrence_rule, tables.quests![2]!.due_on, tables.languages![0]!.new_cards_per_day]).toEqual([null, '2027-01-05', 6]);
    log = await loadAdaptations(store);
    expect(log.map((entry) => [entry.rule, entry.status, entry.change?.kept])).toEqual([
      ['language.daily_goal', 'undone', false],
      ['quest.recurring_pattern', 'undone', true],
    ]);
  });

  it('Wieder aktivieren schreibt den neuen Wert erneut', async () => {
    const { store, tables } = await suggested('hint');
    const language = (await loadAdaptations(store)).find((entry) => entry.rule === 'language.daily_goal')!;
    await undoAdaptation(store, language, LATER);
    const undone = (await loadAdaptations(store)).find((entry) => entry.rule === 'language.daily_goal')!;
    expect(await applyAdaptation(store, undone, LATER)).toBe('applied');
    expect(tables.languages![0]!.new_cards_per_day).toBe(4);
  });

  it('eine Entscheidung gilt für alle Einträge mit gleicher Regel und gleichem Ziel', async () => {
    const { store, tables, language } = await suggested();
    const copy = { ...(tables.adaptations!.find((row) => row.rule === 'language.daily_goal') as Row), id: uuidAt('2026-12-25', 900) };
    tables.adaptations!.push(copy);
    const grouped = groupAdaptations(tables.adaptations as unknown as AdaptationRow[]).find((entry) => entry.rule === 'language.daily_goal')!;
    expect(grouped.ids).toHaveLength(2);
    expect(language.ids).toHaveLength(1);
    await pinAdaptation(store, grouped, true);
    await declineAdaptation(store, grouped, LATER);
    expect(tables.adaptations!.filter((row) => row.rule === 'language.daily_goal').map((row) => [row.status, row.pinned])).toEqual([
      ['declined', 1],
      ['declined', 1],
    ]);
  });

  it('„Alle Anpassungen zurücksetzen“ nimmt jede aktive zurück, auch angeheftete', async () => {
    const { store, tables } = await suggested('hint');
    const log = await loadAdaptations(store);
    await pinAdaptation(store, log[0]!, true);
    expect(await resetAdaptations(store, await loadAdaptations(store), LATER)).toBe(2);
    expect([tables.quests![2]!.recurrence_rule, tables.languages![0]!.new_cards_per_day]).toEqual([null, 6]);
    expect((await loadAdaptations(store)).map((entry) => [entry.status, entry.pinned])).toEqual([
      ['undone', false],
      ['undone', false],
    ]);
    expect(await resetAdaptations(store, await loadAdaptations(store), LATER)).toBe(0);
  });

  it('liest das Log mit der Abfrage der Ansicht', () => {
    expect(ADAPTATIONS).toBe('SELECT id, rule, target, status, title, reason, basis, change, pinned, decided_at FROM adaptations');
  });
});
