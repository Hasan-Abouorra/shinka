import { describe, expect, it } from 'vitest';
import type { AnyDomainEvent } from '@shinka/core';
import type { LocalWriter } from '@shinka/sync';
import {
  dateLabel,
  daysBetween,
  episodeNumber,
  episodeQuests,
  episodeTitle,
  firstDayOf,
  greetingFor,
  hourIn,
  instantOf,
  keywordOf,
  questSentence,
  todaysQuests,
} from '../src/home/episode';
import { toEvent } from '../src/home/events';
import { DEFAULT_LAYOUT, WIDGET_KEYS, columnCountFor, packRows } from '../src/home/layout';
import { setRestDay } from '../src/home/rest-day';
import { activeDaysOf, dayMarkOf, mondayOf, restDaysFrom, rhythmView, upcomingQuests, weekBalance } from '../src/home/week';
import type { QuestRow } from '../src/quests/rows';

// Donnerstag, 24. Dezember 2026; die Woche läuft von Montag, 21., bis Sonntag, 27. Dezember.
const TODAY = '2026-12-24';

let next = 0;
function quest(overrides: Partial<QuestRow> = {}): QuestRow {
  next += 1;
  return {
    id: `q${next}`,
    title: `Quest ${next}`,
    lens: 'general',
    status: 'open',
    priority: 0,
    due_on: null,
    due_at: null,
    due_tz: null,
    recurrence_rule: null,
    payload: '{"v":1}',
    mission_id: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

let eventId = 0;
function event(type: string, localDay: string, payload: Record<string, unknown>, occurredAt = `${localDay}T12:00:00Z`): AnyDomainEvent {
  eventId += 1;
  return {
    id: `e${String(eventId).padStart(4, '0')}`,
    userId: 'u1',
    type,
    occurredAt,
    localDay,
    dedupKey: null,
    payload: { v: 1, ...payload },
  } as AnyDomainEvent;
}

/** Eine erledigte Quest: 10 XP Basis, je 15 Minuten Aufwand 5 XP dazu. */
function completed(localDay: string, stat: string, effortMinutes: number): AnyDomainEvent {
  return event('quest.completed', localDay, { questId: `q-${localDay}`, occurrence: localDay, stat, effortMinutes });
}

function rest(day: string, value: boolean, occurredAt: string): AnyDomainEvent {
  return event('rhythm.rest_day_set', day, { day, rest: value }, occurredAt);
}

describe('Tagesepisode', () => {
  it('schreibt Datum und Abstand zwischen Tagen ohne Zeitzone', () => {
    expect(dateLabel(TODAY)).toBe('Donnerstag, 24. Dezember');
    expect(dateLabel('2027-03-01')).toBe('Montag, 1. März');
    expect(daysBetween('2026-12-20', TODAY)).toBe(4);
    // Über die Umstellung auf Sommerzeit und den Jahreswechsel hinweg zählen ganze Kalendertage.
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('liest Zeitstempel vom Gerät und von der Datenbank', () => {
    expect(instantOf('2026-12-24T15:03:01.123Z')).toBe('2026-12-24T15:03:01.123Z');
    expect(instantOf('2026-12-24 15:03:01.123456+00')).toBe('2026-12-24T15:03:01.123+00:00');
    expect(instantOf('2026-12-24 15:03:01.123456Z')).toBe('2026-12-24T15:03:01.123Z');
    expect(instantOf('kein Datum')).toBeNull();
  });

  it('beginnt mit dem ersten Eintrag und rechnet Zeitstempel in die Zone des Nutzers', () => {
    // 23:30 UTC am 20. ist in Berlin schon der 21.; das früheste Ereignis liegt am 22.
    expect(firstDayOf(['2026-12-22', null, 'kaputt'], ['2026-12-20 23:30:00+00', null], 'Europe/Berlin')).toBe('2026-12-21');
    expect(firstDayOf(['2026-12-22'], ['2026-12-20 23:30:00+00'], 'America/New_York')).toBe('2026-12-20');
    expect(firstDayOf([], [null, 'kaputt'], 'Europe/Berlin')).toBeNull();
  });

  it('zählt die Episode ab Tag 1', () => {
    expect(episodeNumber(null, TODAY)).toBe(1);
    expect(episodeNumber(TODAY, TODAY)).toBe(1);
    expect(episodeNumber('2026-12-20', TODAY)).toBe(5);
    expect(episodeNumber('2025-12-24', TODAY)).toBe(366);
    // Liegt der erste Eintrag nach heute, etwa wegen einer falsch gestellten Uhr, bleibt es bei 1.
    expect(episodeNumber('2026-12-30', TODAY)).toBe(1);
  });

  it('grüßt nach der Stunde in der Zone des Profils', () => {
    const instant = new Date('2026-12-24T22:30:00Z');
    expect(hourIn(instant, 'Europe/Berlin')).toBe(23);
    expect(hourIn(instant, 'Asia/Tokyo')).toBe(7);
    expect(hourIn(new Date('2026-12-24T23:10:00Z'), 'Europe/Berlin')).toBe(0);
    expect([4, 5, 10, 11, 17, 18, 23, 0].map(greetingFor)).toEqual([
      'Gute Nacht',
      'Guten Morgen',
      'Guten Morgen',
      'Guten Tag',
      'Guten Tag',
      'Guten Abend',
      'Guten Abend',
      'Gute Nacht',
    ]);
  });

  it('nennt die offenen Quests des Tages in Worten', () => {
    expect(questSentence(0, 0)).toBe('Heute steht nichts an.');
    expect(questSentence(0, 2)).toBe('Heute steht nichts mehr an.');
    expect(questSentence(1, 0)).toBe('Eine Quest steht heute an.');
    expect(questSentence(3, 1)).toBe('Drei Quests stehen heute an.');
    expect(questSentence(12, 0)).toBe('Zwölf Quests stehen heute an.');
    expect(questSentence(13, 0)).toBe('13 Quests stehen heute an.');
  });

  it('wählt Hauptquest und Nebenquests nach Priorität, Termin, Uhrzeit und Titel', () => {
    const late = quest({ title: 'Später', due_on: TODAY, due_at: '2026-12-24T17:00:00Z', due_tz: 'Europe/Berlin' });
    const early = quest({ title: 'Früher', due_on: TODAY, due_at: '2026-12-24T07:00:00Z', due_tz: 'Europe/Berlin' });
    const overdue = quest({ title: 'Überfällig', due_on: '2026-12-22' });
    const urgent = quest({ title: 'Dringend', due_on: TODAY, priority: 3 });
    const alpha = quest({ title: 'Alpha', due_on: TODAY });
    const hidden = [
      quest({ title: 'Erledigt', due_on: TODAY, status: 'done' }),
      quest({ title: 'Archiviert', due_on: TODAY, status: 'archived' }),
      quest({ title: 'Morgen', due_on: '2026-12-25', priority: 3 }),
      quest({ title: 'Ohne Termin', priority: 3 }),
    ];
    const order = todaysQuests([late, alpha, hidden[0]!, early, overdue, hidden[1]!, urgent, hidden[2]!, hidden[3]!], TODAY);
    expect(order.map((row) => row.title)).toEqual(['Dringend', 'Überfällig', 'Alpha', 'Früher', 'Später']);
  });

  it('nimmt Stichwörter ohne Füllwörter, Ziffern und Satzzeichen', () => {
    expect(keywordOf('Von Weimar zum Grundgesetz')).toBe('Weimar');
    expect(keywordOf('Japanisch: Essen und Trinken')).toBe('Japanisch');
    expect(keywordOf('3x10 Kniebeugen')).toBe('Kniebeugen');
    expect(keywordOf('Offline-Sync implementieren')).toBe('Offline-Sync');
    expect(keywordOf('„Clean Code“ lesen')).toBe('Clean');
    expect(keywordOf('!! 42 a')).toBeNull();
  });

  it('bildet den Titel aus bis zu drei Quests, ohne doppelte Wörter', () => {
    const rows = [
      quest({ title: 'Offline-Sync implementieren' }),
      quest({ title: 'Push Day' }),
      quest({ title: 'push ups' }),
      quest({ title: 'Japanisch: Essen und Trinken' }),
      quest({ title: 'Wochenreview' }),
    ];
    expect(episodeTitle(rows, false)).toBe('Offline-Sync, Push und Japanisch');
    expect(episodeTitle(rows.slice(0, 2), false)).toBe('Offline-Sync und Push');
    expect(episodeTitle(rows.slice(0, 1), false)).toBe('Offline-Sync');
    expect(episodeTitle([quest({ title: '!!' })], false)).toBe('Ein freier Tag');
    expect(episodeTitle([], false)).toBe('Ein freier Tag');
    expect(episodeTitle(rows, true)).toBe('Rasttag');
  });

  it('behält den Titel, wenn eine Quest des Tages abgehakt ist', () => {
    const daily = quest({ title: 'Kanji wiederholen', due_on: '2026-12-25', recurrence_rule: 'FREQ=DAILY' });
    const done = quest({ title: 'Satzbau üben', due_on: TODAY, status: 'done' });
    const open = quest({ title: 'Sync testen', due_on: TODAY, priority: 2 });
    const rows = episodeQuests([daily, done, open, quest({ title: 'Anderes', due_on: '2026-12-26' })], new Set([daily.id, done.id]), TODAY);
    expect(rows.map((row) => row.title)).toEqual(['Sync testen', 'Satzbau üben', 'Kanji wiederholen']);
    expect(episodeTitle(rows, false)).toBe('Sync, Satzbau und Kanji');
  });
});

describe('Wochenrhythmus', () => {
  it('zeigt die Woche von Montag bis Sonntag, verpasste Tage ohne Verlust', () => {
    const view = rhythmView({ today: TODAY, activeDays: new Set(['2026-12-21', '2026-12-22']), restDays: new Set() });
    expect(mondayOf(TODAY)).toBe('2026-12-21');
    expect(view.days.map((day) => `${day.label}:${day.state}`)).toEqual([
      'Mo:active',
      'Di:active',
      'Mi:open',
      'Do:today',
      'Fr:future',
      'Sa:future',
      'So:future',
    ]);
    expect(view.counted).toBe(2);
    expect(view.text).toBe('2 von 5 Tagen geschafft. Noch 3 Tage bis zum Wochenziel.');
    expect(view.restToday).toBe(false);
  });

  it('zählt einen Rasttag wie einen aktiven Tag', () => {
    const view = rhythmView({
      today: TODAY,
      activeDays: new Set(['2026-12-21', '2026-12-22', '2026-12-23']),
      restDays: new Set([TODAY]),
    });
    expect(view.days[3]).toEqual({ day: TODAY, label: 'Do', state: 'rest' });
    expect(view.text).toBe('4 von 5 Tagen geschafft. Ein aktiver Tag oder ein Rasttag fehlt noch.');
    expect(view.restToday).toBe(true);
  });

  it('erreicht das Ziel und zählt die Serie in Wochen', () => {
    const lastWeek = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
    const twoWeeksAgo = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
    const thisWeek = ['2026-12-21', '2026-12-22', '2026-12-23'];
    const running = rhythmView({ today: TODAY, activeDays: new Set([...twoWeeksAgo, ...lastWeek, ...thisWeek]), restDays: new Set(['2026-12-13']) });
    // Die laufende Woche unterbricht die Serie nicht; vorletzte Woche zählt dank Rasttag am Sonntag.
    expect(running.streak).toBe(2);
    expect(running.streakText).toBe('Serie: 2 Wochen');
    const reached = rhythmView({ today: TODAY, activeDays: new Set([...thisWeek, TODAY]), restDays: new Set(['2026-12-20', '2026-12-25']) });
    expect(reached.counted).toBe(4);
    expect(rhythmView({ today: '2026-12-25', activeDays: new Set([...thisWeek, TODAY]), restDays: new Set(['2026-12-25']) }).text).toBe(
      'Wochenziel erreicht. Erholung zählt mit.',
    );
    expect(rhythmView({ today: TODAY, activeDays: new Set(), restDays: new Set() }).streakText).toBe('Noch keine Serie');
    expect(rhythmView({ today: TODAY, activeDays: new Set(lastWeek), restDays: new Set() }).streakText).toBe('Serie: 1 Woche');
  });

  it('liest aktive Tage und Rasttage aus den Ereignissen', () => {
    const events = [
      completed('2026-12-21', 'FIT', 0),
      event('language.card_reviewed', '2026-12-22', { cardId: 'c1', rating: 3, method: 'flashcard' }),
      rest('2026-12-23', true, '2026-12-23T08:00:00Z'),
      rest(TODAY, true, '2026-12-24T08:00:00Z'),
      rest(TODAY, false, '2026-12-24T09:00:00Z'),
    ];
    expect([...activeDaysOf(events)].sort()).toEqual(['2026-12-21', '2026-12-22']);
    expect([...restDaysFrom(events)]).toEqual(['2026-12-23']);
  });
});

describe('Balance und Termine', () => {
  it('zählt XP je Bereich seit Montag, relativ zum größten Wert', () => {
    const events = [
      completed('2026-12-20', 'DEV', 60),
      completed('2026-12-21', 'DEV', 30),
      completed('2026-12-23', 'FIT', 0),
      completed(TODAY, 'DEV', 30),
      completed('2026-12-25', 'LNG', 0),
      rest(TODAY, true, '2026-12-24T08:00:00Z'),
    ];
    const bars = weekBalance(events, TODAY);
    expect(bars.map((bar) => [bar.stat, bar.xp, bar.share])).toEqual([
      ['DEV', 40, 1],
      ['FIT', 10, 0.25],
      ['LNG', 0, 0],
      ['KNW', 0, 0],
      ['GRW', 0, 0],
    ]);
    expect(weekBalance([], TODAY).every((bar) => bar.share === 0)).toBe(true);
  });

  it('zeigt die nächsten offenen Termine nach heute', () => {
    const rows = [
      quest({ title: 'Heute', due_on: TODAY }),
      quest({ title: 'Sonntag', due_on: '2026-12-27' }),
      quest({ title: 'Morgen spät', due_on: '2026-12-25', due_at: '2026-12-25T17:00:00Z', due_tz: 'Europe/Berlin' }),
      quest({ title: 'Morgen', due_on: '2026-12-25', priority: 2 }),
      quest({ title: 'Erledigt', due_on: '2026-12-25', status: 'done' }),
      quest({ title: 'Ohne Termin' }),
      quest({ title: 'Silvester', due_on: '2026-12-31' }),
    ];
    expect(upcomingQuests(rows, TODAY).map((row) => row.title)).toEqual(['Morgen', 'Morgen spät', 'Sonntag']);
    expect(upcomingQuests(rows, TODAY, 5).map((row) => row.title)).toEqual(['Morgen', 'Morgen spät', 'Sonntag', 'Silvester']);
    expect(dayMarkOf('2026-12-25', TODAY)).toEqual({ weekday: 'Fr', date: '25.', relative: 'morgen' });
    expect(dayMarkOf('2027-01-02', TODAY)).toEqual({ weekday: 'Sa', date: '2.', relative: 'in 9 Tagen' });
  });
});

describe('Raster und Rasttag', () => {
  it('nimmt eine, zwei oder drei Spalten nach der Breite neben der Navigation', () => {
    // Desktop mit Seitenleiste: 1024 Punkte Fenster lassen 776 neben der Leiste, 1200 lassen 952.
    expect([0, 390, 679, 680, 776, 939, 940, 952, 1672].map(columnCountFor)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3]);
    // Jede Spaltenzahl zeigt jedes Widget genau einmal (seit ADR 0028 als Zeilen des Rasters).
    for (const columns of [1, 2, 3] as const) {
      expect(
        packRows(WIDGET_KEYS, DEFAULT_LAYOUT.sizes, columns)
          .flat()
          .map((cell) => cell.key)
          .sort(),
      ).toEqual(['balance', 'levels', 'main', 'rhythm', 'side', 'upcoming']);
    }
  });

  it('schreibt den Rasttag als Ereignis ohne Schlüssel für den Tag in der Zone des Nutzers', async () => {
    const inserts: { table: string; values: Record<string, unknown> }[] = [];
    const writer = {
      insert: (table: string, values: Record<string, unknown>) => {
        inserts.push({ table, values });
        return Promise.resolve('e1');
      },
    } as unknown as LocalWriter;
    // 23:30 UTC am 24. ist in Berlin schon der 25. Dezember.
    await setRestDay(writer, true, { now: '2026-12-24T23:30:00.000Z', timeZone: 'Europe/Berlin' });
    await setRestDay(writer, false, { now: '2026-12-24T23:31:00.000Z', timeZone: 'Europe/Berlin' });
    expect(inserts).toEqual([
      {
        table: 'events',
        values: {
          type: 'rhythm.rest_day_set',
          occurred_at: '2026-12-24T23:30:00.000Z',
          local_day: '2026-12-25',
          dedup_key: null,
          payload: { v: 1, day: '2026-12-25', rest: true },
        },
      },
      {
        table: 'events',
        values: {
          type: 'rhythm.rest_day_set',
          occurred_at: '2026-12-24T23:31:00.000Z',
          local_day: '2026-12-25',
          dedup_key: null,
          payload: { v: 1, day: '2026-12-25', rest: false },
        },
      },
    ]);
  });

  it('liest Ereigniszeilen und lässt Unbekanntes außen vor', () => {
    const row = { id: 'e1', type: 'rhythm.rest_day_set', occurred_at: '2026-12-24T08:00:00Z', local_day: TODAY, dedup_key: null, payload: '{"v":1,"day":"2026-12-24","rest":true}' };
    expect(toEvent(row, 'u1')).toEqual({
      id: 'e1',
      userId: 'u1',
      type: 'rhythm.rest_day_set',
      occurredAt: '2026-12-24T08:00:00Z',
      localDay: TODAY,
      dedupKey: null,
      payload: { v: 1, day: TODAY, rest: true },
    });
    expect(toEvent({ ...row, type: 'quest.deleted' }, 'u1')).toBeNull();
    expect(toEvent({ ...row, payload: '{kaputt' }, 'u1')).toBeNull();
  });
});
