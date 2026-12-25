import { describe, expect, it } from 'vitest';
import type { AnyDomainEvent } from '@shinka/core';
import {
  DECLINED_PAUSE_DAYS,
  MIN_DATA_DAYS,
  adaptationModeOf,
  applyValues,
  basisLabel,
  candidatesOf,
  dailyGoalCandidates,
  firstDataDay,
  groupAdaptations,
  recurringPatternCandidates,
  statusLabel,
  undoPlan,
  whenLabel,
  type Adaptation,
  type AdaptationRow,
  type RuleInput,
  type RuleLanguage,
  type RuleQuest,
} from '../src/adapt/adapt';

const ZONE = 'Europe/Berlin';
/** Freitag. Die Woche beginnt am Montag, dem 21. Dezember; die vier Wochen am 30. November. */
const TODAY = '2026-12-25';

/** UUIDv7 mit dem Zeitpunkt eines Tages um 9 Uhr UTC; `n` macht sie eindeutig und ordnet sie. */
function uuidAt(day: string, n = 0): string {
  const hex = (Date.parse(`${day}T09:00:00Z`) + n).toString(16).padStart(12, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7000-8000-${String(n).padStart(12, '0')}`;
}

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

function quest(day: string, n: number, title: string, extra: Partial<RuleQuest> = {}): RuleQuest {
  return { id: uuidAt(day, n), title, status: 'open', recurrence_rule: null, due_on: null, ...extra };
}

/** Ein Ereignis vor vier Wochen sorgt für genug Daten, wo ein Test es nicht anders braucht. */
const EARLY = event('quest.completed', '2026-11-20', { questId: 'q-alt', occurrence: 'once' }, 'quest.completed:q-alt:once');

function input(overrides: Partial<RuleInput> = {}): RuleInput {
  return {
    today: TODAY,
    timeZone: ZONE,
    quests: [],
    languages: [],
    events: [EARLY],
    languageOfCard: new Map(),
    adaptations: [],
    ...overrides,
  };
}

const MOBILITY = [
  quest('2026-12-01', 1, 'Mobility', { status: 'done' }),
  quest('2026-12-08', 2, 'mobility ', { status: 'done' }),
  quest('2026-12-22', 3, 'Mobility'),
];

describe('Einstellung „Anpassung durch die App“', () => {
  it('kennt drei Stufen und nimmt Unbekanntes als „Nur vorschlagen“', () => {
    expect(adaptationModeOf('hint')).toBe('hint');
    expect(adaptationModeOf('off')).toBe('off');
    expect(adaptationModeOf(null)).toBe('suggest');
    expect(adaptationModeOf('auto')).toBe('suggest');
  });
});

describe('Regel „Wiederholte Muster“', () => {
  it('macht die jüngste offene Quest wöchentlich, am Wochentag ihres Anlegens, ab dem nächsten solchen Tag', () => {
    const [candidate, ...rest] = recurringPatternCandidates(input({ quests: MOBILITY }));
    expect(rest).toEqual([]);
    expect(candidate).toEqual({
      rule: 'quest.recurring_pattern',
      target: MOBILITY[2]!.id,
      title: '„Mobility“ jede Woche wiederholen',
      reason: 'Du hast „Mobility“ in 3 der letzten vier Wochen neu angelegt.',
      basis: { weeks: 3, created: 3 },
      change: {
        table: 'quests',
        fields: {
          recurrence_rule: { before: null, after: 'FREQ=WEEKLY;BYDAY=TU' },
          due_on: { before: null, after: '2026-12-29' },
        },
      },
    });
  });

  it('nimmt den Wochentag des Termins und lässt den Termin, wenn es einen gibt', () => {
    const quests = [...MOBILITY.slice(0, 2), quest('2026-12-22', 3, 'Mobility', { due_on: '2026-12-24' })];
    const [candidate] = recurringPatternCandidates(input({ quests }));
    expect(candidate?.change.fields).toEqual({ recurrence_rule: { before: null, after: 'FREQ=WEEKLY;BYDAY=TH' } });
  });

  it('beginnt heute, wenn heute der Wochentag des Anlegens ist', () => {
    const quests = [quest('2026-12-04', 1, 'Wäsche'), quest('2026-12-11', 2, 'Wäsche'), quest('2026-12-18', 3, 'Wäsche')];
    const [candidate] = recurringPatternCandidates(input({ quests }));
    expect(candidate?.target).toBe(quests[2]!.id);
    expect(candidate?.change.fields.recurrence_rule?.after).toBe('FREQ=WEEKLY;BYDAY=FR');
    expect(candidate?.change.fields.due_on?.after).toBe(TODAY);
  });

  it('braucht drei verschiedene der letzten vier Wochen', () => {
    const twoWeeks = [quest('2026-12-01', 1, 'Mobility'), quest('2026-12-03', 2, 'Mobility'), quest('2026-12-22', 3, 'Mobility')];
    expect(recurringPatternCandidates(input({ quests: twoWeeks }))).toEqual([]);
    const tooEarly = [quest('2026-11-24', 1, 'Mobility'), quest('2026-12-08', 2, 'Mobility'), quest('2026-12-22', 3, 'Mobility')];
    expect(recurringPatternCandidates(input({ quests: tooEarly }))).toEqual([]);
  });

  it('schlägt nichts vor, wenn eine davon schon wiederkehrt oder keine mehr offen ist', () => {
    const recurring = [...MOBILITY.slice(0, 2), quest('2026-12-22', 3, 'Mobility', { recurrence_rule: 'FREQ=WEEKLY;BYDAY=TU', due_on: '2026-12-29' })];
    expect(recurringPatternCandidates(input({ quests: recurring }))).toEqual([]);
    const closed = MOBILITY.map((entry, index) => ({ ...entry, status: index === 2 ? 'archived' : 'done' }));
    expect(recurringPatternCandidates(input({ quests: closed }))).toEqual([]);
  });

  it('übergeht Quests ohne UUIDv7, weil ihr Anlegen unbekannt ist', () => {
    const quests = [...MOBILITY, { id: 'q-alt', title: 'Mobility', status: 'open', recurrence_rule: null, due_on: null }];
    expect(recurringPatternCandidates(input({ quests }))[0]?.target).toBe(MOBILITY[2]!.id);
  });
});

const JAPANESE: RuleLanguage = { id: 'lang-ja', name: 'Japanisch', new_cards_per_day: 6, daily_quest_id: 'q-ja' };
const CARDS = new Map([
  ['c1', 'lang-ja'],
  ['c2', 'lang-ja'],
  ['c9', 'lang-es'],
]);

function practice(days: readonly string[], goalDays: readonly string[], cardId = 'c1'): AnyDomainEvent[] {
  return [
    ...days.map((day) => event('language.card_reviewed', day, { cardId, rating: 3 })),
    ...goalDays.map((day) => event('quest.completed', day, { questId: 'q-ja', occurrence: day }, `quest.completed:q-ja:${day}`)),
  ];
}

const FIVE_DAYS = ['2026-12-18', '2026-12-19', '2026-12-21', '2026-12-23', '2026-12-24'];

describe('Regel „Zielerreichung einer Sprache“', () => {
  it('senkt die neuen Karten auf zwei Drittel, wenn an fünf Tagen geübt, das Ziel aber höchstens zweimal erreicht wurde', () => {
    const events = practice(FIVE_DAYS, ['2026-12-19', '2026-12-23']);
    expect(dailyGoalCandidates(input({ languages: [JAPANESE], events, languageOfCard: CARDS }))).toEqual([
      {
        rule: 'language.daily_goal',
        target: 'lang-ja',
        title: 'Japanisch: 4 statt 6 neue Karten am Tag',
        reason: 'An 5 der letzten sieben Tage geübt, das Tagesziel aber zweimal erreicht.',
        basis: { practicedDays: 5, goalDays: 2, before: 6 },
        change: { table: 'languages', fields: { new_cards_per_day: { before: 6, after: 4 } } },
      },
    ]);
  });

  it('zählt Wiedererkennen als Übung, nur die sieben Tage bis gestern und jeden Tag einmal', () => {
    const events = [
      ...practice(FIVE_DAYS.slice(0, 4), []),
      event('language.card_recognized', '2026-12-24', { cardId: 'c2' }, 'language.card_recognized:c2:2026-12-24'),
      event('language.card_reviewed', '2026-12-24', { cardId: 'c1', rating: 3 }),
    ];
    expect(dailyGoalCandidates(input({ languages: [JAPANESE], events, languageOfCard: CARDS }))[0]?.basis).toEqual({
      practicedDays: 5,
      goalDays: 0,
      before: 6,
    });
    const today = [...practice(FIVE_DAYS.slice(0, 4), []), ...practice([TODAY], [])];
    expect(dailyGoalCandidates(input({ languages: [JAPANESE], events: today, languageOfCard: CARDS }))).toEqual([]);
    const elsewhere = [...practice(FIVE_DAYS.slice(0, 4), []), ...practice(['2026-12-24'], [], 'c9')];
    expect(dailyGoalCandidates(input({ languages: [JAPANESE], events: elsewhere, languageOfCard: CARDS }))).toEqual([]);
  });

  it('schlägt nichts vor bei drei erreichten Tagen, vier Übungstagen oder einer Karte am Tag', () => {
    expect(dailyGoalCandidates(input({ languages: [JAPANESE], events: practice(FIVE_DAYS, FIVE_DAYS.slice(0, 3)), languageOfCard: CARDS }))).toEqual([]);
    expect(dailyGoalCandidates(input({ languages: [JAPANESE], events: practice(FIVE_DAYS.slice(1), []), languageOfCard: CARDS }))).toEqual([]);
    const one = { ...JAPANESE, new_cards_per_day: 1 };
    expect(dailyGoalCandidates(input({ languages: [one], events: practice(FIVE_DAYS, []), languageOfCard: CARDS }))).toEqual([]);
    const noQuest = { ...JAPANESE, daily_quest_id: null };
    expect(dailyGoalCandidates(input({ languages: [noQuest], events: practice(FIVE_DAYS, []), languageOfCard: CARDS }))).toEqual([]);
  });

  it('rundet und bleibt bei mindestens einer Karte', () => {
    const per = (count: number) =>
      dailyGoalCandidates(input({ languages: [{ ...JAPANESE, new_cards_per_day: count }], events: practice(FIVE_DAYS, []), languageOfCard: CARDS }))[0]?.change
        .fields.new_cards_per_day?.after;
    expect([per(2), per(3), per(5), per(10)]).toEqual([1, 2, 3, 7]);
  });

  it('schreibt „nie“ und „einmal“ aus', () => {
    const reason = (goalDays: readonly string[]) =>
      dailyGoalCandidates(input({ languages: [JAPANESE], events: practice(FIVE_DAYS, goalDays), languageOfCard: CARDS }))[0]?.reason;
    expect(reason([])).toBe('An 5 der letzten sieben Tage geübt, das Tagesziel aber nie erreicht.');
    expect(reason(['2026-12-21'])).toBe('An 5 der letzten sieben Tage geübt, das Tagesziel aber einmal erreicht.');
  });
});

function adaptation(over: Partial<Adaptation> & Pick<Adaptation, 'rule' | 'target' | 'status'>): Adaptation {
  return {
    id: uuidAt('2026-12-20', 50),
    ids: [uuidAt('2026-12-20', 50)],
    title: 'Titel',
    reason: 'Grund',
    basis: {},
    change: null,
    details: {},
    pinned: false,
    decidedAt: null,
    createdAt: Date.parse('2026-12-20T09:00:00Z'),
    ...over,
  };
}

describe('Leitplanken', () => {
  const both = () => input({ quests: MOBILITY, languages: [JAPANESE], events: [EARLY, ...practice(FIVE_DAYS, [])], languageOfCard: CARDS });

  it('schlägt beide Regeln vor, wenn alles passt', () => {
    expect(candidatesOf(both()).map((candidate) => candidate.rule)).toEqual(['quest.recurring_pattern', 'language.daily_goal']);
  });

  it('wartet auf 14 Tage Daten, gezählt ab dem ersten Ereignis oder dem ersten Anlegen einer Quest', () => {
    const recent = (first: string) =>
      input({ quests: [quest(first, 0, 'Lesen'), ...MOBILITY.slice(2)], languages: [JAPANESE], events: practice(FIVE_DAYS, []), languageOfCard: CARDS });
    expect(firstDataDay(recent('2026-12-12'))).toBe('2026-12-12');
    expect(candidatesOf(recent('2026-12-13')).map((candidate) => candidate.rule)).toEqual([]);
    expect(candidatesOf(recent('2026-12-12')).map((candidate) => candidate.rule)).toEqual(['language.daily_goal']);
    expect(MIN_DATA_DAYS).toBe(14);
    expect(candidatesOf(input({ events: [] }))).toEqual([]);
  });

  it('fasst ein angeheftetes Ziel nicht an und schlägt Bekanntes nicht doppelt vor', () => {
    const target = MOBILITY[2]!.id;
    for (const status of ['suggested', 'active', 'undone'] as const) {
      const known = adaptation({ rule: 'quest.recurring_pattern', target, status });
      expect(candidatesOf({ ...both(), adaptations: [known] }).map((candidate) => candidate.target)).toEqual(['lang-ja']);
    }
    const pinned = adaptation({ rule: 'other.rule', target: 'lang-ja', status: 'active', pinned: true });
    expect(candidatesOf({ ...both(), adaptations: [pinned] }).map((candidate) => candidate.target)).toEqual([target]);
  });

  it('pausiert nach einem „Ablehnen“ 30 Tage', () => {
    const declined = (decidedAt: string) => adaptation({ rule: 'language.daily_goal', target: 'lang-ja', status: 'declined', decidedAt });
    expect(DECLINED_PAUSE_DAYS).toBe(30);
    expect(candidatesOf({ ...both(), adaptations: [declined('2026-11-26T10:00:00Z')] }).map((c) => c.target)).toEqual([MOBILITY[2]!.id]);
    expect(candidatesOf({ ...both(), adaptations: [declined('2026-11-25T10:00:00Z')] }).map((c) => c.target)).toEqual([MOBILITY[2]!.id, 'lang-ja']);
  });
});

function row(over: Partial<AdaptationRow> & Pick<AdaptationRow, 'id'>): AdaptationRow {
  return {
    rule: 'language.daily_goal',
    target: 'lang-ja',
    status: 'suggested',
    title: 'Japanisch: 4 statt 6 neue Karten am Tag',
    reason: 'Grund',
    basis: '{"practicedDays":5,"goalDays":1,"before":6}',
    change: '{"table":"languages","fields":{"new_cards_per_day":{"before":6,"after":4}}}',
    pinned: 0,
    decided_at: null,
    ...over,
  };
}

describe('Anpassungs-Log', () => {
  it('fasst gleiche Regel und gleiches Ziel von zwei Geräten zusammen, die neuesten zuerst', () => {
    const phone = row({ id: uuidAt('2026-12-22', 1) });
    const laptop = row({ id: uuidAt('2026-12-22', 7), title: 'Neuer Titel' });
    const quest = row({ id: uuidAt('2026-12-21', 3), rule: 'quest.recurring_pattern', target: 'q1', title: 'Mobility', change: 'kaputt', basis: '[1]' });
    const log = groupAdaptations([quest, phone, laptop]);
    expect(log.map((entry) => [entry.id, entry.ids, entry.title, entry.status, entry.pinned])).toEqual([
      [laptop.id, [laptop.id, phone.id], 'Neuer Titel', 'suggested', false],
      [quest.id, [quest.id], 'Mobility', 'suggested', false],
    ]);
    expect(log[0]?.change).toEqual({ table: 'languages', fields: { new_cards_per_day: { before: 6, after: 4 } } });
    expect(log[0]?.basis).toEqual({ practicedDays: 5, goalDays: 1, before: 6 });
    expect([log[1]?.change, log[1]?.basis]).toEqual([null, {}]);
  });

  it('zeigt eine Entscheidung vor einem doppelten Vorschlag, der später ankam, und liest Zeitstempel von PowerSync', () => {
    const decided = row({ id: uuidAt('2026-12-22', 1), status: 'active', pinned: 1, decided_at: '2026-12-22 10:15:00.123456+00' });
    const late = row({ id: uuidAt('2026-12-22', 7), title: 'Doppelter Vorschlag' });
    const [entry] = groupAdaptations([late, decided]);
    expect([entry?.id, entry?.ids, entry?.status, entry?.pinned, entry?.decidedAt]).toEqual([
      decided.id,
      [decided.id, late.id],
      'active',
      true,
      '2026-12-22T10:15:00.123+00:00',
    ]);
  });

  it('beschriftet Status, Zeitpunkt und Datenbasis', () => {
    expect(statusLabel({ status: 'active', pinned: true })).toBe('aktiv, angeheftet');
    expect(statusLabel({ status: 'active', pinned: false })).toBe('aktiv');
    expect(statusLabel({ status: 'suggested', pinned: false })).toBe('vorgeschlagen');
    expect(statusLabel({ status: 'declined', pinned: false })).toBe('abgelehnt');
    expect(statusLabel({ status: 'undone', pinned: false })).toBe('zurückgenommen');
    const at = (day: string) => Date.parse(`${day}T09:00:00Z`);
    expect([at(TODAY), at('2026-12-24'), at('2026-12-18'), 0].map((ms) => whenLabel(ms, TODAY, ZONE))).toEqual(['heute', 'gestern', 'vor 7 Tagen', '']);
    expect(basisLabel({ rule: 'quest.recurring_pattern', basis: { weeks: 3, created: 4 } })).toBe('Datenbasis: in 3 von 4 Wochen angelegt, zusammen 4-mal.');
    expect(basisLabel({ rule: 'language.daily_goal', basis: { practicedDays: 5, goalDays: 1 } })).toBe(
      'Datenbasis: 5 Tage mit Übungen, 1 mit erreichtem Tagesziel in den letzten sieben Tagen.',
    );
    expect(basisLabel({ rule: 'language.daily_goal', basis: {} })).toBeNull();
  });
});

describe('Wirkung und Rückgängig', () => {
  const change = {
    table: 'quests' as const,
    fields: { recurrence_rule: { before: null, after: 'FREQ=WEEKLY;BYDAY=TU' }, due_on: { before: null, after: '2026-12-29' } },
  };

  it('schreibt die neuen Werte', () => {
    expect(applyValues(change)).toEqual({ recurrence_rule: 'FREQ=WEEKLY;BYDAY=TU', due_on: '2026-12-29' });
  });

  it('stellt alte Werte nur dort her, wo noch die neuen stehen', () => {
    expect(undoPlan(change, { recurrence_rule: 'FREQ=WEEKLY;BYDAY=TU', due_on: '2026-12-29', due_at: null })).toEqual({
      values: { recurrence_rule: null, due_on: null },
      outcome: 'restored',
    });
    expect(undoPlan(change, { recurrence_rule: 'FREQ=WEEKLY;BYDAY=TU', due_on: '2027-01-05', due_at: null })).toEqual({
      values: { recurrence_rule: null },
      outcome: 'kept',
    });
    const language = { table: 'languages' as const, fields: { new_cards_per_day: { before: 6, after: 4 } } };
    expect(undoPlan(language, { new_cards_per_day: 4 })).toEqual({ values: { new_cards_per_day: 6 }, outcome: 'restored' });
    expect(undoPlan(language, { new_cards_per_day: 5 })).toEqual({ values: {}, outcome: 'kept' });
  });

  it('lässt den Tag eines Termins, dem man eine Uhrzeit gegeben hat', () => {
    expect(undoPlan(change, { recurrence_rule: 'FREQ=WEEKLY;BYDAY=TU', due_on: '2026-12-29', due_at: '2026-12-29T17:00:00Z' })).toEqual({
      values: { recurrence_rule: null },
      outcome: 'kept',
    });
  });
});
