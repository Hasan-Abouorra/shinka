import { describe, expect, it } from 'vitest';
import type { AnyDomainEvent, StatId } from '@shinka/core';
import { columnsOf, isSyncedTable, type LocalWriter } from '@shinka/sync';
import { groupAdaptations, isChallengeRule, type Adaptation, type AdaptationRow } from '../src/adapt/adapt';
import { acceptChallenge, declineChallenge, undoChallenge } from '../src/explore/challenge-store';
import {
  ACCEPTED_PAUSE_DAYS,
  DECLINED_PAUSE_DAYS,
  MAX_CHALLENGES,
  areaOrder,
  dailyChallenges,
  questOfDecision,
  type ChallengeInput,
} from '../src/explore/challenges';
import type { Topic } from '../src/explore/explore';
import { comboAfter, comboLabel } from '../src/languages/exercises';

const ZONE = 'Europe/Berlin';
const TODAY = '2026-12-25';

let eventId = 0;
function event(type: string, localDay: string, payload: Record<string, unknown>, dedupKey: string | null = null): AnyDomainEvent {
  eventId += 1;
  return {
    id: `e${String(eventId).padStart(5, '0')}`,
    userId: 'u1',
    type,
    occurredAt: `${localDay}T12:00:00Z`,
    localDay,
    dedupKey,
    payload: { v: 1, ...payload },
  } as AnyDomainEvent;
}

function topic(id: string, title: string, stat: StatId, extra: Partial<Topic> = {}): Topic {
  return { id, title, stat, done: false, activeDays: 3, lastDay: '2026-12-24', focusMinutes: 0, tags: [], next: null, ...extra };
}

const SYNC = topic('q-sync', 'Sync-Engine bauen', 'DEV');
const APP = topic('q-app', 'App-Prototyp', 'DEV', { activeDays: 1 });
const SQUAT = topic('q-squat', 'Kniebeugen', 'FIT');
const JAPANESE = topic('q-ja', 'Japanisch', 'LNG');
const WEIMAR = topic('q-weimar', 'Weimarer Republik verstehen', 'KNW');
const RITUAL = topic('q-ritual', 'Morgenseiten', 'GRW');

/** Fünf Karten für Japanisch, zwei für Spanisch. */
const CARDS = new Map([
  ['c1', 'q-ja'],
  ['c2', 'q-ja'],
  ['c3', 'q-ja'],
  ['c4', 'q-ja'],
  ['c5', 'q-ja'],
  ['s1', 'q-es'],
  ['s2', 'q-es'],
]);

function input(overrides: Partial<ChallengeInput> = {}): ChallengeInput {
  return {
    today: TODAY,
    timeZone: ZONE,
    topics: [SYNC, APP, SQUAT, JAPANESE, WEIMAR, RITUAL],
    events: [],
    questOfCard: CARDS,
    decisions: [],
    ...overrides,
  };
}

/** Alle vier Bereiche einzeln, damit die Auswahl von drei aus vier nicht stört. */
function only(topics: readonly Topic[], overrides: Partial<ChallengeInput> = {}) {
  return dailyChallenges(input({ topics, ...overrides })).map((challenge) => ({ rule: challenge.rule, target: challenge.target, title: challenge.title, reason: challenge.reason }));
}

describe('Vorlagen der Herausforderungen', () => {
  it('Development: Fokus auf das aktivste offene Projekt, mit dem letzten Fokus als Grund', () => {
    expect(only([SYNC, APP])).toEqual([
      { rule: 'challenge.focus', target: 'q-sync', title: '25 Minuten Fokus auf „Sync-Engine bauen“', reason: 'Noch keine Fokus-Session für dieses Projekt.' },
    ]);
    const yesterday = [event('focus.session_completed', '2026-12-24', { questId: 'q-sync', minutes: 25 })];
    expect(only([SYNC], { events: yesterday })[0]?.reason).toBe('Zuletzt gestern im Fokus.');
    const today = [event('focus.session_completed', TODAY, { questId: 'q-sync', minutes: 25 })];
    expect(only([SYNC, APP], { events: today })[0]?.target).toBe('q-app');
  });

  it('Fitness: ein Satz mehr als beim letzten Mal, ohne Satz das erste Training, nach einem Satz heute nichts', () => {
    expect(only([SQUAT])).toEqual([{ rule: 'challenge.extra_set', target: 'q-squat', title: 'Erstes Training: „Kniebeugen“', reason: 'Noch kein Satz eingetragen.' }]);
    const before = [event('fitness.set_logged', '2026-12-20', { questId: 'q-squat', itemId: 'i1', reps: 5, weightKg: 60 }, 'fitness.set_logged:i1')];
    expect(only([SQUAT], { events: before })).toEqual([
      { rule: 'challenge.extra_set', target: 'q-squat', title: 'Bei „Kniebeugen“ einen Satz mehr als beim letzten Mal', reason: 'Zuletzt am 20.12. trainiert.' },
    ]);
    const today = [...before, event('fitness.set_logged', TODAY, { questId: 'q-squat', itemId: 'i2', reps: 5, weightKg: 60 }, 'fitness.set_logged:i2')];
    expect(only([SQUAT], { events: today })).toEqual([]);
  });

  it('Languages: Hören ab fünf Karten, wenn in den letzten 14 Tagen nichts per Hören geübt wurde', () => {
    expect(only([JAPANESE])).toEqual([
      { rule: 'challenge.listening', target: 'q-ja', title: '5 Karten Japanisch per Hören üben', reason: 'In den letzten zwei Wochen nichts per Hören geübt.' },
    ]);
    expect(only([topic('q-es', 'Spanisch', 'LNG')])).toEqual([]);
    const listened = (day: string) => [event('language.card_reviewed', day, { cardId: 'c2', rating: 3, method: 'listening' })];
    expect(only([JAPANESE], { events: listened('2026-12-12') })).toEqual([]);
    expect(only([JAPANESE], { events: listened('2026-12-11') })).toHaveLength(1);
    const flashcards = [event('language.card_reviewed', TODAY, { cardId: 'c2', rating: 3, method: 'flashcard' })];
    expect(only([JAPANESE], { events: flashcards })).toHaveLength(1);
  });

  it('Knowledge: eine Erkenntnis zur aktivsten offenen Recherche, nicht nach einer von heute', () => {
    expect(only([WEIMAR])).toEqual([
      { rule: 'challenge.insight', target: 'q-weimar', title: 'Eine Erkenntnis zu „Weimarer Republik verstehen“ festhalten', reason: 'Noch keine Erkenntnis festgehalten.' },
    ]);
    const insight = (day: string, note: string) => event('knowledge.insight_captured', day, { questId: 'q-weimar', noteId: note }, `knowledge.insight_captured:${note}`);
    expect(only([WEIMAR], { events: [insight('2026-12-23', 'n1')] })[0]?.reason).toBe('Zuletzt am 23.12. eine Erkenntnis festgehalten.');
    expect(only([WEIMAR], { events: [insight('2026-12-23', 'n1'), insight(TODAY, 'n2')] })).toEqual([]);
  });

  it('übergeht erledigte Themen und Growth', () => {
    expect(only([{ ...SYNC, done: true }, APP]).map((challenge) => challenge.target)).toEqual(['q-app']);
    expect(only([RITUAL])).toEqual([]);
  });
});

describe('Auswahl je Tag', () => {
  it('zeigt höchstens drei, je Bereich eine, in der Reihenfolge des Tages', () => {
    const challenges = dailyChallenges(input());
    expect(challenges).toHaveLength(MAX_CHALLENGES);
    const stats = challenges.map((challenge) => challenge.stat);
    expect(new Set(stats).size).toBe(3);
    expect(stats).toEqual(areaOrder(TODAY).slice(0, 3));
    expect(challenges.every((challenge) => challenge.state.kind === 'open' && challenge.decision === null)).toBe(true);
  });

  it('ist auf jedem Gerät gleich und wechselt über die Tage', () => {
    expect(dailyChallenges(input())).toEqual(dailyChallenges(input()));
    const orders = new Set(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].map((day) => areaOrder(day).join(',')));
    expect(orders.size).toBeGreaterThan(1);
    expect([...orders].every((order) => order.split(',').sort().join(',') === 'DEV,FIT,KNW,LNG')).toBe(true);
  });

  it('füllt mit dem nächsten Bereich auf, wenn einer nichts hat', () => {
    const withoutFirst = input({ topics: [SYNC, SQUAT, JAPANESE, WEIMAR].filter((entry) => entry.stat !== areaOrder(TODAY)[0]) });
    expect(dailyChallenges(withoutFirst).map((challenge) => challenge.stat)).toEqual(areaOrder(TODAY).slice(1));
  });
});

function decision(rule: string, target: string, status: 'active' | 'declined', decidedAt: string, details: Record<string, unknown> = {}): Adaptation {
  return {
    id: `d-${rule}-${target}`,
    ids: [`d-${rule}-${target}`],
    rule,
    target,
    status,
    title: `Titel von ${target}`,
    reason: `Grund von ${target}`,
    basis: {},
    change: null,
    details,
    pinned: false,
    decidedAt,
    createdAt: Date.parse(decidedAt),
  };
}

describe('Entscheidungen und Leitplanken', () => {
  it('pausiert nach dem Annehmen 7 Tage und nach „Nicht interessiert“ 30 Tage; dann rückt das nächste Thema nach', () => {
    expect([ACCEPTED_PAUSE_DAYS, DECLINED_PAUSE_DAYS]).toEqual([7, 30]);
    const target = (decisions: Adaptation[]) => only([SYNC, APP], { decisions })[0]?.target;
    expect(target([decision('challenge.focus', 'q-sync', 'active', '2026-12-19T09:00:00Z')])).toBe('q-app');
    expect(target([decision('challenge.focus', 'q-sync', 'active', '2026-12-18T09:00:00Z')])).toBe('q-sync');
    expect(target([decision('challenge.focus', 'q-sync', 'declined', '2026-11-26T09:00:00Z')])).toBe('q-app');
    expect(target([decision('challenge.focus', 'q-sync', 'declined', '2026-11-25T09:00:00Z')])).toBe('q-sync');
  });

  it('lässt eine Entscheidung von heute stehen, auch wenn die Vorlage nicht mehr passt, und ersetzt sie nicht', () => {
    const accepted = decision('challenge.focus', 'q-sync', 'active', `${TODAY}T08:00:00Z`, { table: 'quests', quest: 'q-neu' });
    const events = [event('focus.session_completed', TODAY, { questId: 'q-sync', minutes: 25 })];
    const [challenge] = dailyChallenges(input({ topics: [SYNC, APP], events, decisions: [accepted] }));
    expect(challenge).toMatchObject({ rule: 'challenge.focus', target: 'q-sync', title: 'Titel von q-sync', state: { kind: 'accepted', questId: 'q-neu' } });
    expect(challenge?.decision).toBe(accepted);
    const declined = decision('challenge.focus', 'q-sync', 'declined', `${TODAY}T08:00:00Z`);
    expect(dailyChallenges(input({ topics: [SYNC, APP], decisions: [declined] })).map((entry) => [entry.target, entry.state.kind])).toEqual([['q-sync', 'declined']]);
  });

  it('liest die angelegte Quest aus der Entscheidung und erkennt die Regeln der Herausforderungen', () => {
    expect(questOfDecision({ details: { table: 'quests', quest: 'q1' } })).toBe('q1');
    expect(questOfDecision({ details: {} })).toBeNull();
    expect([isChallengeRule('challenge.focus'), isChallengeRule('quest.recurring_pattern')]).toEqual([true, false]);
  });
});

describe('Combo-Zähler', () => {
  it('zählt richtige Antworten in Folge und zeigt sich ab zwei', () => {
    const run = [true, true, true, false, true].reduce<number[]>((all, correct) => [...all, comboAfter(all.at(-1) ?? 0, correct)], []);
    expect(run).toEqual([1, 2, 3, 0, 1]);
    expect([comboLabel(0), comboLabel(1), comboLabel(2), comboLabel(12)]).toEqual([null, null, 'Combo ×2', 'Combo ×12']);
  });
});

type Row = Record<string, unknown>;

/** Lokale Datenbank im Speicher; jede Spalte muss es im lokalen Schema geben, wie in SQLite. */
function fakeStore(tables: Record<string, Row[]>) {
  let next = 0;
  const check = (table: string, names: readonly string[]) => {
    if (!isSyncedTable(table)) {
      throw new Error(`Keine lokale Tabelle: ${table}`);
    }
    const known = new Set(['id', ...Object.keys(columnsOf(table))]);
    const unknown = names.filter((name) => !known.has(name));
    if (unknown.length > 0) {
      throw new Error(`no such column in ${table}: ${unknown.join(', ')}`);
    }
  };
  const stored = (value: unknown) => (typeof value === 'object' && value !== null ? JSON.stringify(value) : typeof value === 'boolean' ? Number(value) : value);
  const writer = {
    async insert(table: string, values: Row) {
      check(table, Object.keys(values));
      next += 1;
      const id = `id-${next}`;
      (tables[table] ??= []).push({ id, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, stored(value)])) });
      return id;
    },
    async update(table: string, id: string, changes: Row) {
      check(table, Object.keys(changes));
      Object.assign((tables[table] ?? []).find((row) => row.id === id) ?? {}, changes);
    },
    async remove(table: string, id: string) {
      tables[table] = (tables[table] ?? []).filter((row) => row.id !== id);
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
      check(table, [...names, ...(filter === undefined ? [] : [filter])]);
      return (tables[table] ?? [])
        .filter((row) => filter === undefined || row[filter] === parameters[0])
        .map((row) => Object.fromEntries(names.map((name) => [name, row[name] ?? null])) as T);
    },
  };
  return { store: { writer, database }, tables };
}

const FOCUS = { rule: 'challenge.focus' as const, target: 'q-sync', stat: 'DEV' as const, title: '25 Minuten Fokus auf „Sync-Engine bauen“', reason: 'Zuletzt gestern im Fokus.' };
const NOW = `${TODAY}T08:00:00.000Z`;

function log(tables: Record<string, Row[]>) {
  return groupAdaptations((tables.adaptations ?? []) as unknown as AdaptationRow[]);
}

describe('Annehmen, Ablehnen und Rückgängig', () => {
  it('Annehmen legt eine allgemeine Quest für heute an und vermerkt sie in der Entscheidung', async () => {
    const { store, tables } = fakeStore({});
    const quest = await acceptChallenge(store, FOCUS, { today: TODAY, now: NOW });
    expect(tables.quests).toEqual([
      { id: quest, title: FOCUS.title, lens: 'general', status: 'open', priority: 0, due_on: TODAY, tags: '[]', payload: '{"v":1}', payload_version: 1 },
    ]);
    const [entry] = log(tables);
    expect(entry).toMatchObject({ rule: 'challenge.focus', target: 'q-sync', status: 'active', title: FOCUS.title, reason: FOCUS.reason, pinned: false });
    expect(questOfDecision(entry!)).toBe(quest);
  });

  it('Ablehnen legt nur die Entscheidung an', async () => {
    const { store, tables } = fakeStore({});
    await declineChallenge(store, FOCUS, NOW);
    expect(tables.quests).toBeUndefined();
    expect(log(tables).map((entry) => [entry.rule, entry.status])).toEqual([['challenge.focus', 'declined']]);
  });

  it('Rückgängig entfernt die Entscheidung und die offene Quest, auch die eines zweiten Geräts', async () => {
    const { store, tables } = fakeStore({});
    await acceptChallenge(store, FOCUS, { today: TODAY, now: NOW });
    await acceptChallenge(store, FOCUS, { today: TODAY, now: NOW });
    const [entry] = log(tables);
    expect(entry?.ids).toHaveLength(2);
    await undoChallenge(store, entry!);
    expect([tables.quests, tables.adaptations]).toEqual([[], []]);
  });

  it('Rückgängig lässt eine erledigte Quest stehen', async () => {
    const { store, tables } = fakeStore({});
    const quest = await acceptChallenge(store, FOCUS, { today: TODAY, now: NOW });
    tables.quests![0]!.status = 'done';
    await undoChallenge(store, log(tables)[0]!);
    expect(tables.quests!.map((row) => row.id)).toEqual([quest]);
    expect(tables.adaptations).toEqual([]);
  });
});
