import { describe, expect, it } from 'vitest';
import { INTERESTS, STARTER_CARDS_PER_DAY, languageNameOf, planOf, showsWelcome, starterLabel, startersFor } from '../src/onboarding/onboarding';

const TODAY = '2026-12-25';

describe('Karte „Willkommen“ (ADR 0041, Punkt 2)', () => {
  it('nur für ein neues Konto und erst nach dem ersten Abgleich', () => {
    expect(showsWelcome({ answer: null, quests: 0, hasSynced: true })).toBe(true);
    expect(showsWelcome({ answer: null, quests: 0, hasSynced: false })).toBe(false);
    expect(showsWelcome({ answer: null, quests: 1, hasSynced: true })).toBe(false);
    expect(showsWelcome({ answer: 'later', quests: 0, hasSynced: true })).toBe(false);
    expect(showsWelcome({ answer: 'done', quests: 0, hasSynced: true })).toBe(false);
  });
});

describe('Vorschläge je Interesse (Punkt 4)', () => {
  it('in der Reihenfolge der Bereiche; Sprachen nur mit dem Namen einer Sprache', () => {
    expect(INTERESTS.map((interest) => interest.label)).toEqual(['Entwicklung', 'Fitness', 'Sprachen', 'Wissen', 'Rituale']);
    const all = new Set(['GRW', 'LNG', 'FIT', 'KNW', 'DEV'] as const);
    expect(startersFor(all, 'Spanisch').map((starter) => starter.key)).toEqual([
      'dev-project',
      'fit-push',
      'fit-pull',
      'fit-legs',
      'lng-cards',
      'knw-reading',
      'grw-meditation',
    ]);
    expect(startersFor(new Set(['LNG']), null)).toEqual([]);
    expect(startersFor(new Set(), 'Spanisch')).toEqual([]);
  });

  it('liest den Namen der Sprache aus der Eingabe', () => {
    expect(languageNameOf('  Brasilianisches   Portugiesisch ')).toBe('Brasilianisches Portugiesisch');
    expect(languageNameOf('   ')).toBeNull();
    expect(languageNameOf('x'.repeat(50))).toHaveLength(40);
  });

  it('beschreibt jeden Vorschlag in einer Zeile', () => {
    const labels = startersFor(new Set(['FIT', 'LNG', 'KNW', 'DEV', 'GRW']), 'Japanisch').map(starterLabel);
    expect(labels).toEqual([
      'Eigenes Projekt starten',
      'Push: Bankdrücken 3 × 8, jeden Montag',
      'Pull: Rudern 3 × 10, jeden Mittwoch',
      'Legs: Kniebeugen 3 × 8, jeden Freitag',
      `Japanisch: ${STARTER_CARDS_PER_DAY} neue Karten am Tag`,
      'Leseliste: Was will ich als Nächstes lesen?',
      'Meditation, 10 Minuten am Tag',
    ]);
  });
});

describe('Quests aus den Vorschlägen über die Typerkennung (Punkte 4 und 5)', () => {
  const starters = startersFor(new Set(['FIT', 'LNG', 'KNW', 'DEV', 'GRW']), 'Spanisch');

  it('ergibt gültige Quests der erwarteten Lens; eine neue Sprache führt zu ihrem Formular', () => {
    const plan = planOf(starters, TODAY, () => null);
    expect(plan.drafts.map((draft) => [draft.title, draft.lens, draft.recurrence])).toEqual([
      ['Eigenes Projekt starten', 'dev', null],
      ['Bankdrücken', 'fitness', 'FREQ=WEEKLY;BYDAY=MO'],
      ['Rudern', 'fitness', 'FREQ=WEEKLY;BYDAY=WE'],
      ['Kniebeugen', 'fitness', 'FREQ=WEEKLY;BYDAY=FR'],
      ['Was will ich als Nächstes lesen?', 'knowledge', null],
      ['Meditation 10 min', 'ritual', 'FREQ=DAILY'],
    ]);
    expect(plan.drafts.every((draft) => draft.valid)).toBe(true);
    expect(plan.drafts[1]!.items.map((item) => item.payload)).toEqual([{ v: 1, name: 'Bankdrücken', sets: 3, reps: 8, weightKg: null }]);
    expect(plan.drafts[4]!.payload).toEqual({ v: 1, researchQuestion: 'Was will ich als Nächstes lesen?' });
    expect(plan.language).toEqual({ name: 'Spanisch', cardsPerDay: STARTER_CARDS_PER_DAY });
  });

  it('legt für eine vorhandene Sprache nichts an, denn sie hat ihre tägliche Quest', () => {
    const plan = planOf(startersFor(new Set(['LNG']), 'Spanisch'), TODAY, (name) => (name === 'Spanisch' ? 'spanisch-id' : null));
    expect(plan).toEqual({ drafts: [], language: null });
  });

  it('legt nur die gewählten an', () => {
    const plan = planOf(
      starters.filter((starter) => starter.key === 'grw-meditation'),
      TODAY,
      () => null,
    );
    expect(plan.drafts.map((draft) => draft.title)).toEqual(['Meditation 10 min']);
    expect(plan.language).toBeNull();
  });
});
