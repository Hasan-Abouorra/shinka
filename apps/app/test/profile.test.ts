import { describe, expect, it } from 'vitest';
import type { AnyDomainEvent, StatId } from '@shinka/core';
import { addDays } from '@shinka/lenses';
import type { SyncClient } from '../src/sync/sync-client';
import {
  DEFAULT_INTENSITY,
  displayNameOf,
  intensityOf,
  saveProfile,
  showsXpInMessages,
  weeklyTargetOf,
  worldOf,
  xpToastsOf,
  type Profile,
} from '../src/account/profile';
import { DEFAULT_LAYOUT } from '../src/home/layout';
import { activeDaysByStat, activeDaysOf, statOfEvent, weekActiveDays } from '../src/home/week';
import { xpLine } from '../src/languages/exercises';
import { sinceLabel, targetLabel } from '../src/profile/labels';
import { activityLines, barsOf, historyFinding, identityLine, longestRhythmRun, progressOf, weeklyActiveDays } from '../src/progress/progress';

// Donnerstag, 24. Dezember 2026; die Woche läuft von Montag, 21., bis Sonntag, 27. Dezember.
const TODAY = '2026-12-24';
const MONDAY = '2026-12-21';

let eventId = 0;
function event(type: string, localDay: string, payload: Record<string, unknown>, dedupKey: string | null = null): AnyDomainEvent {
  eventId += 1;
  return {
    id: `p${String(eventId).padStart(5, '0')}`,
    userId: 'u1',
    type,
    occurredAt: `${localDay}T12:00:00Z`,
    localDay,
    dedupKey,
    payload: { v: 1, ...payload },
  } as AnyDomainEvent;
}

function completed(localDay: string, stat: StatId | null): AnyDomainEvent {
  const questId = `q-${eventId}`;
  return event('quest.completed', localDay, { questId, occurrence: 'once', stat, effortMinutes: 0 }, `quest.completed:${questId}:once`);
}

describe('Einstellungen im Profil', () => {
  it('liest Welt, Intensität und Wochenziel; Unbekanntes gilt als Standard', () => {
    expect(worldOf('asa')).toBe('asa');
    expect(worldOf('sumi')).toBe('sumi');
    expect(worldOf(null)).toBe('yoru');
    expect(worldOf('Asa')).toBe('yoru');
    expect(intensityOf('off')).toBe('off');
    expect(intensityOf('full')).toBe('full');
    expect(intensityOf('laut')).toBe(DEFAULT_INTENSITY);
    expect(intensityOf(undefined)).toBe('subtle');
    expect(weeklyTargetOf(3)).toBe(3);
    expect(weeklyTargetOf(7)).toBe(7);
    expect(weeklyTargetOf(0)).toBe(5);
    expect(weeklyTargetOf(8)).toBe(5);
    expect(weeklyTargetOf(2.5)).toBe(5);
    expect(weeklyTargetOf(null)).toBe(5);
  });

  it('liest „XP in Meldungen“: SQLite hält 0 oder 1, ohne Wert ist der Schalter aus (ADR 0036)', () => {
    expect(xpToastsOf(1)).toBe(true);
    expect(xpToastsOf(true)).toBe(true);
    expect(xpToastsOf(0)).toBe(false);
    expect(xpToastsOf(false)).toBe(false);
    expect(xpToastsOf(null)).toBe(false);
    expect(xpToastsOf(undefined)).toBe(false);
  });

  it('nennt XP in Meldungen bei „Voll“ immer, bei „Dezent“ nur mit dem Schalter, bei „Aus“ nie', () => {
    expect(showsXpInMessages('full', false)).toBe(true);
    expect(showsXpInMessages('full', true)).toBe(true);
    expect(showsXpInMessages('subtle', false)).toBe(false);
    expect(showsXpInMessages('subtle', true)).toBe(true);
    expect(showsXpInMessages('off', true)).toBe(false);
    expect(showsXpInMessages('off', false)).toBe(false);
    // Der Standard eines neuen Profils: „Dezent“ ohne Schalter, also Meldungen ohne XP.
    expect(showsXpInMessages(intensityOf(null), xpToastsOf(null))).toBe(false);
  });

  it('macht aus einer Eingabe einen Anzeigenamen: ohne Rand, leer heißt keiner, höchstens 80 Zeichen', () => {
    expect(displayNameOf('  Mira   Okafor ')).toBe('Mira Okafor');
    expect(displayNameOf('   ')).toBeNull();
    expect(displayNameOf('進'.repeat(90))).toBe('進'.repeat(80));
  });

  it('schreibt jede Einstellung in ihre Spalte und legt ein fehlendes Profil an', async () => {
    const calls: unknown[][] = [];
    const writer = {
      insert: (...args: unknown[]) => {
        calls.push(['insert', ...args]);
        return Promise.resolve('u1');
      },
      update: (...args: unknown[]) => {
        calls.push(['update', ...args]);
        return Promise.resolve();
      },
    };
    const client = { writer, session: { userId: 'u1' } } as unknown as SyncClient;
    const profile = (exists: boolean): Profile => ({
      exists,
      timeZone: 'Europe/Berlin',
      settings: { captureVocabulary: { hantel: 'fitness' } },
      vocabulary: { hantel: 'fitness' },
      displayName: null,
      createdAt: null,
      homeLayout: DEFAULT_LAYOUT,
      world: 'yoru',
      intensity: 'subtle',
      weeklyTarget: 5,
      adaptationMode: 'suggest',
      xpToasts: false,
      titleKey: null,
      lightKey: null,
      onboarding: null,
    });
    await saveProfile(client, profile(true), { intensity: 'off' });
    await saveProfile(client, profile(false), { world: 'asa', weekly_target: 3 });
    await saveProfile(client, profile(true), { adaptation_mode: 'hint' });
    await saveProfile(client, profile(true), { xp_toasts: true });
    expect(calls).toEqual([
      ['update', 'profiles', 'u1', { intensity: 'off' }],
      [
        'insert',
        'profiles',
        { timezone: 'Europe/Berlin', app_locale: 'de', settings: { captureVocabulary: { hantel: 'fitness' } }, world: 'asa', weekly_target: 3 },
        { id: 'u1' },
      ],
      ['update', 'profiles', 'u1', { adaptation_mode: 'hint' }],
      ['update', 'profiles', 'u1', { xp_toasts: true }],
    ]);
  });

  it('beschriftet Dauer und Wochenziel', () => {
    expect(sinceLabel(1)).toBe('seit einem Tag dabei');
    expect(sinceLabel(12)).toBe('seit 12 Tagen dabei');
    expect(targetLabel(1)).toBe('1 aktiver Tag pro Woche');
    expect(targetLabel(5)).toBe('5 aktive Tage pro Woche');
  });
});

describe('Intensität „Aus“: aktive Tage statt XP', () => {
  it('ordnet Ereignisse ihrem Bereich zu; Rasttage, Fokus und Quests ohne Stat zählen nicht', () => {
    expect(statOfEvent(completed(TODAY, 'GRW'))).toBe('GRW');
    expect(statOfEvent(completed(TODAY, null))).toBeNull();
    expect(statOfEvent(event('dev.step_completed', TODAY, { questId: 'q', itemId: 'i' }))).toBe('DEV');
    expect(statOfEvent(event('fitness.set_logged', TODAY, { questId: 'q', itemId: 'i', reps: 5, weightKg: 50 }))).toBe('FIT');
    expect(statOfEvent(event('language.card_recognized', TODAY, { cardId: 'k', day: TODAY, method: 'matching' }))).toBe('LNG');
    expect(statOfEvent(event('knowledge.insight_captured', TODAY, { questId: 'q', noteId: 'n' }))).toBe('KNW');
    expect(statOfEvent(event('focus.session_completed', TODAY, { questId: null, minutes: 25 }))).toBeNull();
    expect(statOfEvent(event('rhythm.rest_day_set', TODAY, { day: TODAY, rest: true }))).toBeNull();
  });

  it('zählt je Bereich verschiedene Tage, diese Woche bis heute', () => {
    const events = [
      completed(MONDAY, 'DEV'),
      completed(MONDAY, 'DEV'),
      event('dev.step_completed', TODAY, { questId: 'q', itemId: 'i1' }),
      completed(addDays(MONDAY, -1), 'DEV'),
      completed(addDays(TODAY, 1), 'DEV'),
      event('language.card_reviewed', '2026-12-22', { cardId: 'k', rating: 3, method: 'flashcard' }),
    ];
    expect(activeDaysByStat(events)).toEqual({ DEV: 4, FIT: 0, LNG: 1, KNW: 0, GRW: 0 });
    expect(weekActiveDays(events, TODAY).map((bar) => [bar.stat, bar.days, bar.share])).toEqual([
      ['DEV', 2, 1],
      ['FIT', 0, 0],
      ['LNG', 1, 0.5],
      ['KNW', 0, 0],
      ['GRW', 0, 0],
    ]);
    expect(activityLines(events, TODAY).map((line) => line.days)).toEqual([2, 0, 1, 0, 0]);
  });

  it('zeigt den Verlauf in aktiven Tagen je Woche und sagt den Vergleich in aktiven Tagen', () => {
    const oldest = addDays(MONDAY, -77);
    // Ein Tag nach heute zählt in dieser Woche noch nicht.
    const events = [completed(oldest, 'FIT'), completed(addDays(oldest, 1), 'FIT'), completed(MONDAY, 'FIT'), completed(addDays(TODAY, 1), 'FIT')];
    const bars = barsOf(weeklyActiveDays(events, TODAY), 'FIT');
    expect(bars.map((bar) => bar.xp)).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(historyFinding('FIT', bars, oldest, 'days')).toBe('−50 % in den letzten sechs Wochen gegenüber den sechs davor.');
    expect(historyFinding('KNW', barsOf(weeklyActiveDays(events, TODAY), 'KNW'), oldest, 'days')).toBe(
      'In den letzten zwölf Wochen noch kein aktiver Tag in Knowledge.',
    );
    expect(historyFinding('FIT', bars.map((bar, index) => ({ ...bar, xp: index < 6 ? 0 : bar.xp })), oldest, 'days')).toBe(
      'In den sechs Wochen davor gab es in Fitness noch keinen aktiven Tag.',
    );
  });

  it('nennt im Statusfenster ohne Klasse keine XP', () => {
    expect(identityLine(null, null, false)).toBe('Deine Klasse zeigt sich, sobald du in zwei Bereichen vorankommst.');
    expect(identityLine('Mönch', null, false)).toBe('Klasse Mönch');
  });

  it('lässt XP aus der Zeile der Sprach-Lens weg', () => {
    expect(xpLine(3, 2)).toBe('3 Bewertungen heute · 2 wiedererkannt · +8 XP Languages');
    expect(xpLine(3, 2, false)).toBe('3 Bewertungen heute · 2 wiedererkannt');
  });
});

describe('Wochenziel aus dem Profil', () => {
  it('zählt „Der Beständige“ mit dem eigenen Ziel', () => {
    // Acht Wochen mit je drei aktiven Tagen: Mit dem Standard von fünf Tagen reicht das nicht, mit drei schon.
    const events = Array.from({ length: 8 }, (_, week) => [0, 1, 2].map((offset) => completed(addDays(MONDAY, -7 * (week + 1) + offset), 'DEV'))).flat();
    expect(longestRhythmRun(activeDaysOf(events), new Set())).toBe(0);
    expect(longestRhythmRun(activeDaysOf(events), new Set(), 3)).toBe(8);
    const steady = (target?: number) => progressOf({ events, sets: [], sources: [], today: TODAY, target }).achievements.find((item) => item.id === 'steady');
    expect(steady()!.got).toBe(false);
    expect(steady(3)!.got).toBe(true);
  });
});
