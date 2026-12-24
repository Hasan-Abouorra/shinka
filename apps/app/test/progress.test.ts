import { describe, expect, it } from 'vitest';
import { STATS, type AnyDomainEvent, type StatId } from '@shinka/core';
import { addDays, type LoggedSet } from '@shinka/lenses';
import {
  CLASS_NAMES,
  RADAR_GEOMETRY,
  barsOf,
  classOf,
  firstRecord,
  historyFinding,
  identityLine,
  keptRestDays,
  longestRhythmRun,
  progressOf,
  radarLabel,
  radarOf,
  radarPoint,
  radarPolygon,
  restNote,
  statLines,
  titleOf,
  weeklyTotals,
} from '../src/progress/progress';
import { activeDaysOf, mondayOf, restDaysFrom } from '../src/home/week';

// Donnerstag, 24. Dezember 2026; die Woche läuft von Montag, 21., bis Sonntag, 27. Dezember.
const TODAY = '2026-12-24';
const MONDAY = '2026-12-21';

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

/** Eine erledigte Quest ohne Aufwand: 10 XP. */
function completed(localDay: string, stat: StatId, questId = `q-${localDay}-${eventId}`): AnyDomainEvent {
  return event('quest.completed', localDay, { questId, occurrence: 'once', stat, effortMinutes: 0 }, `quest.completed:${questId}:once`);
}

function rest(day: string, value = true): AnyDomainEvent {
  return event('rhythm.rest_day_set', day, { day, rest: value });
}

function reviewed(localDay: string, cardId: string): AnyDomainEvent {
  return event('language.card_reviewed', localDay, { cardId, rating: 3, method: 'flashcard' });
}

function step(localDay: string, itemId: string): AnyDomainEvent {
  return event('dev.step_completed', localDay, { questId: 'q-dev', itemId }, `dev.step_completed:${itemId}`);
}

let setId = 0;
function set(exercise: string, weightKg: number | null, reps: number): LoggedSet {
  setId += 1;
  // UUIDv7-ähnlich: Die IDs ordnen die Sätze nach Zeit.
  return { id: `0190${String(setId).padStart(4, '0')}`, questId: 'q-fit', exerciseId: null, exercise, occurrence: 'once', reps, weightKg };
}

/** Fünf aktive Tage von Montag bis Freitag einer Woche. */
function fullWeek(monday: string, stat: StatId = 'DEV'): AnyDomainEvent[] {
  return [0, 1, 2, 3, 4].map((offset) => completed(addDays(monday, offset), stat));
}

/** Über `progressOf`, wie die App: Doppelte Ereignisse fallen vorher weg. */
function achievementsFor(events: AnyDomainEvent[], sets: LoggedSet[] = [], sources: { pagesTotal?: number; pagesRead?: number; percentRead?: number }[] = []) {
  return progressOf({ events, sets, sources, today: TODAY }).achievements;
}

function byId(events: AnyDomainEvent[], sets: LoggedSet[] = [], sources: { pagesTotal?: number; pagesRead?: number; percentRead?: number }[] = []) {
  return Object.fromEntries(achievementsFor(events, sets, sources).map((achievement) => [achievement.id, achievement]));
}

describe('Stats und Gesamtstufe', () => {
  it('rechnet Stufe, XP in der Stufe und XP dieser Woche je Stat', () => {
    const events = [
      ...Array.from({ length: 45 }, (_, index) => completed(addDays('2026-10-01', index), 'DEV')),
      completed(MONDAY, 'FIT'),
      completed(TODAY, 'FIT'),
      completed(addDays(MONDAY, -1), 'FIT'),
    ];
    const lines = statLines(events, TODAY);
    const dev = lines.find((line) => line.stat === 'DEV')!;
    // 450 XP: Stufe 1 braucht 400, also Stufe 2 mit 50 von 600.
    expect(dev).toMatchObject({ xp: 450, level: 2, xpIntoLevel: 50, xpForNext: 600, week: 0 });
    const fit = lines.find((line) => line.stat === 'FIT')!;
    // Sonntag zählt zur Vorwoche.
    expect(fit).toMatchObject({ xp: 30, level: 1, xpIntoLevel: 30, xpForNext: 400, week: 20 });
    expect(lines.map((line) => line.stat)).toEqual([...STATS]);
  });

  it('zählt doppelte Ereignisse einmal, auch über Wochen hinweg', () => {
    const first = completed('2026-11-02', 'DEV', 'q-doppelt');
    const second = { ...completed(MONDAY, 'DEV', 'q-doppelt'), occurredAt: `${MONDAY}T12:00:00Z` } as AnyDomainEvent;
    const view = progressOf({ events: [first, second], sets: [], sources: [], today: TODAY });
    expect(view.stats.find((line) => line.stat === 'DEV')!.xp).toBe(10);
    // Die zweite Meldung derselben Quest zählt auch in der Woche nicht.
    expect(view.weeks.at(-1)!.totals.DEV).toBe(0);
    expect(view.overall).toBe(5);
  });
});

describe('Radar', () => {
  it('vergleicht mit dem Stand bis einschließlich vor 28 Tagen', () => {
    const cutoff = addDays(TODAY, -28);
    const events = [
      ...Array.from({ length: 40 }, (_, index) => completed(addDays(cutoff, -index), 'DEV')),
      ...Array.from({ length: 20 }, (_, index) => completed(addDays(cutoff, index + 1), 'DEV')),
    ];
    const radar = radarOf(events, TODAY);
    // Bis zum Stichtag 400 XP, also genau Stufe 2; jetzt 600 XP, Stufe 2 mit 200 von 600.
    expect(radar.before.DEV).toBe(2);
    expect(radar.now.DEV).toBeCloseTo(2 + 200 / 600, 5);
    expect(radar.now.FIT).toBe(1);
    expect(radar.max).toBe(4);
    expect(radarLabel(radar)).toBe(
      'Stufen jetzt: Development 2, Fitness 1, Languages 1, Knowledge 1, Growth 1. Vor vier Wochen: Development 2, Fitness 1, Languages 1, Knowledge 1, Growth 1.',
    );
  });

  it('wächst mit der höchsten Stufe und legt Development nach oben', () => {
    const events = Array.from({ length: 300 }, (_, index) => completed(addDays('2025-01-01', index), 'KNW'));
    const radar = radarOf(events, TODAY);
    // 3.000 XP: 400 + 600 + 800 + 1.000 = 2.800 bis Stufe 5, dann 200 von 1.200.
    expect(Math.floor(radar.now.KNW)).toBe(5);
    expect(radar.max).toBe(6);
    expect(radarPoint(0, 1)).toEqual([RADAR_GEOMETRY.cx, RADAR_GEOMETRY.cy - RADAR_GEOMETRY.r]);
    const [first] = radarPolygon({ DEV: 3, FIT: 0, LNG: 0, KNW: 0, GRW: 0 }, 6).split(' ');
    expect(first).toBe(`160.0,${(150 - 105 / 2).toFixed(1)}`);
    // Werte über dem Maßstab bleiben am Rand.
    expect(radarPoint(1, 2)).toEqual(radarPoint(1, 1));
  });
});

describe('XP pro Woche', () => {
  it('liefert zwölf Wochen ab Montag, die älteste zuerst, und lässt Zukunft und Älteres weg', () => {
    const oldest = addDays(MONDAY, -77);
    const events = [
      completed(oldest, 'DEV'),
      completed(addDays(oldest, -1), 'DEV'),
      completed(MONDAY, 'DEV'),
      completed(TODAY, 'DEV'),
      completed(addDays(TODAY, 1), 'DEV'),
      completed(addDays(MONDAY, -7), 'FIT'),
    ];
    const weeks = weeklyTotals(events, TODAY);
    expect(weeks).toHaveLength(12);
    expect(weeks[0]!.monday).toBe(oldest);
    expect(weeks[11]!.monday).toBe(MONDAY);
    expect(barsOf(weeks, 'DEV').map((bar) => bar.xp)).toEqual([10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20]);
    expect(barsOf(weeks, 'FIT').map((bar) => bar.xp)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0]);
  });

  it('sagt den Vergleich der letzten sechs Wochen nur, wenn das Konto alle zwölf abdeckt', () => {
    const bars = (values: number[]) => values.map((xp, index) => ({ monday: addDays('2026-10-05', 7 * index), xp }));
    const rising = bars([20, 80, 20, 50, 50, 50, 50, 50, 50, 50, 50, 0]);
    expect(historyFinding('DEV', rising, '2026-10-05')).toBe('−7 % in den letzten sechs Wochen gegenüber den sechs davor.');
    expect(historyFinding('DEV', bars([10, 10, 10, 10, 10, 10, 20, 20, 20, 20, 20, 20]), '2026-01-01')).toBe(
      '+100 % in den letzten sechs Wochen gegenüber den sechs davor.',
    );
    expect(historyFinding('DEV', bars([10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10]), '2026-10-05')).toBe('Gleich viel wie in den sechs Wochen davor.');
    expect(historyFinding('DEV', rising, '2026-10-06')).toBe('Den Vergleich mit den sechs Wochen davor gibt es, sobald zwölf Wochen beisammen sind.');
    expect(historyFinding('FIT', bars([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), '2026-10-05')).toBe('In den letzten zwölf Wochen noch keine XP in Fitness.');
    expect(historyFinding('GRW', bars([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 30, 0]), '2026-01-01')).toBe(
      'In den sechs Wochen davor gab es in Personal Growth noch keine XP.',
    );
  });
});

describe('Klasse und Titel', () => {
  it('ergibt sich aus den zwei Stats mit den meisten XP', () => {
    expect(classOf({ DEV: 500, FIT: 300, LNG: 10, KNW: 0, GRW: 0 })).toBe('Runenschmied');
    expect(classOf({ DEV: 10, FIT: 0, LNG: 0, KNW: 600, GRW: 200 })).toBe('Weiser');
    // Gleichstand: die Reihenfolge der Stats entscheidet.
    expect(classOf({ DEV: 0, FIT: 50, LNG: 50, KNW: 50, GRW: 0 })).toBe('Wanderer');
    expect(classOf({ DEV: 100, FIT: 0, LNG: 0, KNW: 0, GRW: 0 })).toBeNull();
  });

  it('hat für jedes der zehn Paare einen eigenen Namen', () => {
    const names = new Set<string>();
    for (const [index, first] of STATS.entries()) {
      for (const second of STATS.slice(index + 1)) {
        const totals = { DEV: 0, FIT: 0, LNG: 0, KNW: 0, GRW: 0, [first]: 20, [second]: 10 };
        const name = classOf(totals);
        expect(name).not.toBeNull();
        names.add(name!);
      }
    }
    expect(names.size).toBe(10);
    expect(Object.keys(CLASS_NAMES)).toHaveLength(10);
  });

  it('schreibt Klasse und Titel in eine Zeile', () => {
    expect(identityLine('Runenschmied', 'Der Beständige')).toBe('Klasse Runenschmied, Titel „Der Beständige“');
    expect(identityLine('Runenschmied', null)).toBe('Klasse Runenschmied');
    expect(identityLine(null, 'Der Beständige')).toBe('Titel „Der Beständige“');
    expect(identityLine(null, null)).toBe('Deine Klasse zeigt sich, sobald zwei Bereiche XP haben.');
  });
});

describe('Erfolge', () => {
  it('zählt Schritte, verschiedene Karten und vollständig gelesene Quellen', () => {
    const events = [
      ...Array.from({ length: 9 }, (_, index) => step('2026-12-01', `s${index}`)),
      step('2026-12-02', 's0'),
      reviewed('2026-12-01', 'k1'),
      reviewed('2026-12-02', 'k1'),
      reviewed('2026-12-02', 'k2'),
      // Wiedererkennen zählt nicht als gelernt.
      event('language.card_recognized', '2026-12-02', { cardId: 'k3', day: '2026-12-02', method: 'matching' }, 'language.card_recognized:k3:2026-12-02'),
    ];
    const sources = [{ pagesTotal: 100, pagesRead: 100 }, { pagesTotal: 100, pagesRead: 99 }, { percentRead: 100 }, {}];
    const achievements = byId(events, [], sources);
    // Der doppelte Schritt hat denselben Schlüssel und zählt einmal.
    expect(achievements.steps).toMatchObject({ got: false, state: '9 von 10' });
    expect(achievements.cards).toMatchObject({ got: false, state: '2 von 100' });
    expect(achievements.sources).toMatchObject({ got: false, state: '2 von 5' });
    expect(achievements.sources!.detail).toBe('Lies fünf Quellen vollständig. 2 sind geschafft.');
    const done = byId([...events, step('2026-12-03', 's9')], [], Array.from({ length: 5 }, () => ({ percentRead: 100 })));
    expect(done.steps).toMatchObject({ got: true, state: 'freigeschaltet' });
    expect(done.sources).toMatchObject({ got: true, state: 'freigeschaltet' });
  });

  it('erkennt die erste Bestleistung erst, wenn ein Satz einen früheren übertrifft', () => {
    expect(firstRecord([set('Bankdrücken', 60, 5)])).toBeNull();
    // Leichter oder eine andere Übung ist keine Bestleistung.
    expect(firstRecord([set('Bankdrücken', 60, 5), set('Bankdrücken', 57.5, 8), set('Kniebeugen', 100, 5)])).toBeNull();
    // Die IDs ordnen nach Zeit: Der leichtere Satz entsteht zuerst.
    const lighter = set('Bankdrücken', 60, 5);
    const heavier = set('bankdrücken ', 62.5, 5);
    expect(firstRecord([heavier, lighter])).toBe(heavier);
    // Gleiches Gewicht, mehr Wiederholungen zählt auch; Körpergewicht zählt als 0 kg.
    const fewer = set('Klimmzüge', null, 8);
    const more = set('Klimmzüge', null, 9);
    expect(firstRecord([fewer, more])).toBe(more);
    const achievements = byId([], [set('Bankdrücken', 60, 5), set('Bankdrücken', 62.5, 5)]);
    expect(achievements.record).toMatchObject({ got: true, state: '62,5 kg × 5', detail: 'Erste Bestleistung: Bankdrücken mit 62,5 kg × 5.' });
    expect(byId([]).record).toMatchObject({ got: false, state: 'offen' });
  });

  it('schaltet „Der Beständige“ nach acht Wochen in Folge frei und gibt den Titel', () => {
    const mondays = Array.from({ length: 8 }, (_, index) => addDays(MONDAY, -7 * (index + 1)));
    const eight = mondays.flatMap((monday) => fullWeek(monday));
    expect(longestRhythmRun(activeDaysOf(eight), new Set())).toBe(8);
    const achievements = achievementsFor(eight);
    expect(achievements.find((achievement) => achievement.id === 'steady')).toMatchObject({ got: true, state: 'freigeschaltet' });
    expect(titleOf(achievements)).toBe('Der Beständige');

    // Eine Woche mit nur vier Tagen unterbricht die Folge; ein Rasttag füllt sie wieder auf.
    const gap = eight.filter((item) => item.localDay !== addDays(mondays[3]!, 4));
    expect(longestRhythmRun(activeDaysOf(gap), new Set())).toBe(4);
    const steady = byId(gap).steady!;
    expect(steady).toMatchObject({ got: false, state: '4 von 8 Wochen' });
    expect(steady.detail).toBe('Erreiche acht Wochen in Folge dein Wochenziel. Deine längste Folge: 4 Wochen.');
    expect(longestRhythmRun(activeDaysOf(gap), new Set([addDays(mondays[3]!, 5)]))).toBe(8);
    expect(titleOf(achievementsFor(gap))).toBeNull();
  });

  it('zählt nur eingehaltene Rasttage: vorbei und ohne Fortschritt, drei im selben Monat', () => {
    const events = [rest('2026-11-07'), rest('2026-11-14'), rest('2026-11-28'), completed('2026-11-28', 'FIT'), rest('2026-12-05'), rest(TODAY)];
    const active = activeDaysOf(events);
    const rests = restDaysFrom(events);
    // Der 28. November hatte Fortschritt, heute ist noch nicht vorbei.
    expect(keptRestDays(active, rests, TODAY)).toEqual(['2026-11-07', '2026-11-14', '2026-12-05']);
    expect(byId(events).rested).toMatchObject({ got: false, state: '1 von 3' });
    const three = [...events, rest('2026-11-21')];
    expect(byId(three).rested).toMatchObject({ got: true, state: 'freigeschaltet' });
    // Zurückgenommene Rasttage zählen nicht.
    expect(byId([...three, rest('2026-11-21', false)]).rested!.got).toBe(false);
  });

  it('sagt, wie viele Rasttage diesen Monat eingehalten wurden', () => {
    expect(restNote([], TODAY)).toBe(
      'Rasttage zählen mit: Ein eingeplanter Rasttag hält den Wochenrhythmus wie ein aktiver Tag. Fortschritt entsteht auch in der Erholung.',
    );
    expect(restNote(['2026-11-30', '2026-12-05'], TODAY)).toBe(
      'Rasttage zählen mit: Diesen Monat hast du einen eingehalten. Fortschritt entsteht auch in der Erholung.',
    );
    expect(restNote(['2026-12-05', '2026-12-12', '2026-12-19'], TODAY)).toBe(
      'Rasttage zählen mit: Diesen Monat hast du drei eingehalten. Fortschritt entsteht auch in der Erholung.',
    );
  });
});

describe('Progress als Ganzes', () => {
  it('setzt Klasse, Titel, Erfolge und den ersten Tag aus denselben Daten zusammen', () => {
    const mondays = Array.from({ length: 8 }, (_, index) => addDays(MONDAY, -7 * (index + 1)));
    const events = [...mondays.flatMap((monday) => fullWeek(monday)), reviewed(addDays(MONDAY, -14), 'k1'), reviewed(addDays(MONDAY, -14), 'k2')];
    const view = progressOf({ events, sets: [set('Bankdrücken', 60, 5), set('Bankdrücken', 62.5, 5)], sources: [], today: TODAY });
    expect(view.klass).toBe('Glyphenweber');
    expect(view.identity).toBe('Klasse Glyphenweber, Titel „Der Beständige“');
    expect(view.firstDay).toBe(mondays.at(-1));
    expect(view.achievements.filter((achievement) => achievement.got).map((achievement) => achievement.id)).toEqual(['record', 'steady']);
    // 400 XP in Development sind genau Stufe 2, die anderen vier stehen auf 1.
    expect(view.overall).toBe(6);
    expect(mondayOf(view.weeks.at(-1)!.monday)).toBe(MONDAY);
  });
});
