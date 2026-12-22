import { describe, expect, it } from 'vitest';
import { templateFor } from '@shinka/lenses';
import type { LocalWriter, RowValues } from '@shinka/sync';
import { cardViewOf } from '../src/languages/cards';
import { recordRecognition, type CardRow, type Entry, type Language, type ReviewRow } from '../src/languages/data';
import { planOf, recognitionsOf } from '../src/languages/day';
import { doneLine, matchingRoundOf, presentationOf, xpLine } from '../src/languages/exercises';

const CONTEXT = { now: '2026-12-22T21:30:00.000Z', timeZone: 'Europe/Berlin' };

function language(overrides: Partial<Language> = {}): Language {
  return {
    id: 'sprache',
    name: 'Spanisch',
    code: 'es',
    direction: 'ltr',
    baseLanguage: 'de',
    newCardsPerDay: 2,
    desiredRetention: 0.9,
    ignoreMarks: true,
    dailyQuestId: 'quest',
    ...overrides,
  };
}

function entry(id: string, fields: Record<string, string>): Entry {
  return { id, fields: new Map(Object.entries(fields)), tags: [] };
}

const SPANISH = templateFor('es');
const BEBER = entry('e1', {
  word: 'beber',
  meaning: 'trinken',
  example: 'Quiero beber agua.',
});
const OTHERS = [entry('e2', { word: 'comer', meaning: 'essen' }), entry('e3', { word: 'árbol', meaning: 'Baum' }), entry('e4', { word: 'casa', meaning: 'Haus' })];

function presentation(overrides: Partial<Parameters<typeof presentationOf>[0]>) {
  return presentationOf({
    mode: 'flashcard',
    direction: 'reverse',
    template: SPANISH,
    entry: BEBER,
    learned: true,
    entries: [BEBER, ...OTHERS],
    languageCode: 'es',
    seed: 'k1|2026-12-22',
    ...overrides,
  });
}

describe('Übungsformen der Sprach-Lens', () => {
  it('lässt rückwärts eintippen; vorwärts kommt die Karte als Karteikarte', () => {
    expect(presentation({ mode: 'typing' })).toEqual({
      kind: 'typing',
      answers: ['beber'],
    });
    expect(presentation({ mode: 'typing', direction: 'forward' })).toEqual({
      kind: 'flashcard',
    });
  });

  it('macht aus dem Beispielsatz einen Lückentext, mit der Bedeutung als Hinweis; sonst Karteikarte', () => {
    expect(presentation({ mode: 'cloze' })).toEqual({
      kind: 'cloze',
      cloze: { before: 'Quiero ', answer: 'beber', after: ' agua.' },
      hint: 'trinken',
    });
    // Eckige Klammern legen die Lücke fest, auch für eine gebeugte Form.
    const bracketed = entry('e1', {
      word: 'beber',
      meaning: 'trinken',
      example: 'Ayer [bebí] agua.',
    });
    expect(presentation({ mode: 'cloze', entry: bracketed })).toMatchObject({
      kind: 'cloze',
      cloze: { before: 'Ayer ', answer: 'bebí', after: ' agua.' },
    });
    // Ohne passendes Wort, ohne Beispielsatz und vorwärts gibt es keine Lücke.
    expect(
      presentation({
        mode: 'cloze',
        entry: entry('e1', {
          word: 'beber',
          meaning: 'trinken',
          example: 'Bebo agua.',
        }),
      }),
    ).toEqual({ kind: 'flashcard' });
    expect(presentation({ mode: 'cloze', entry: OTHERS[0]! })).toEqual({
      kind: 'flashcard',
    });
    expect(presentation({ mode: 'cloze', direction: 'forward' })).toEqual({
      kind: 'flashcard',
    });
  });

  it('liest vorwärts vor, was vorn stünde; das Wort allein und mit Artikel gelten als Antwort', () => {
    expect(presentation({ mode: 'listening', direction: 'forward' })).toEqual({
      kind: 'listening',
      spoken: 'beber',
      answers: ['beber'],
    });
    const hund = entry('d1', { word: 'Hund', article: 'der', meaning: 'dog' });
    expect(
      presentation({
        mode: 'listening',
        direction: 'forward',
        template: templateFor('de'),
        entry: hund,
        languageCode: 'de',
      }),
    ).toEqual({
      kind: 'listening',
      spoken: 'der Hund',
      answers: ['Hund', 'der Hund'],
    });
    // Arabisch: Die Stimme liest das vokalisierte Wort; beide Schreibweisen gelten.
    const kitab = entry('a1', {
      word: 'كتاب',
      vocalized: 'كِتَاب',
      transliteration: 'kitāb',
      meaning: 'Buch',
    });
    expect(
      presentation({
        mode: 'listening',
        direction: 'forward',
        template: templateFor('ar'),
        entry: kitab,
        languageCode: 'ar',
      }),
    ).toEqual({
      kind: 'listening',
      spoken: 'كِتَاب',
      answers: ['كتاب', 'كِتَاب'],
    });
    expect(presentation({ mode: 'listening' })).toEqual({ kind: 'flashcard' });
  });

  it('zeigt bei Multiple Choice vier Antworten aus anderen Einträgen, nur für gelernte Karten', () => {
    const forward = presentation({ mode: 'choice', direction: 'forward' });
    expect(forward).toMatchObject({
      kind: 'choice',
      prompt: 'beber',
      correct: 'trinken',
    });
    const options = forward.kind === 'choice' ? forward.options : [];
    expect([...options].sort()).toEqual(['Baum', 'Haus', 'essen', 'trinken'].sort());
    // Gleiche Karte, gleicher Tag: gleiche Reihenfolge.
    expect(presentation({ mode: 'choice', direction: 'forward' })).toEqual(forward);
    const reverse = presentation({ mode: 'choice' });
    expect(reverse).toMatchObject({
      kind: 'choice',
      prompt: 'trinken',
      correct: 'beber',
    });
    expect(reverse.kind === 'choice' ? [...reverse.options].sort() : []).toEqual(['árbol', 'beber', 'casa', 'comer'].sort());
    expect(presentation({ mode: 'choice', learned: false })).toEqual({
      kind: 'flashcard',
    });
    // Ohne drei andere Antworten kommt die Karte als Karteikarte.
    expect(presentation({ mode: 'choice', entries: [BEBER, ...OTHERS.slice(0, 2)] })).toEqual({ kind: 'flashcard' });
  });

  it('stellt eine Runde Zuordnen aus gelernten Karten, je Eintrag eine, ohne Zurückgestellte', () => {
    const cards = new Map(
      [
        { id: 'k1', entry_id: 'e1' },
        { id: 'k2', entry_id: 'e1' },
        { id: 'k3', entry_id: 'e2' },
        { id: 'k5', entry_id: 'e3' },
        { id: 'k7', entry_id: 'e4' },
      ].map((card) => [card.id, card]),
    );
    const entries = new Map([BEBER, ...OTHERS].map((item) => [item.id, item]));
    const round = matchingRoundOf({
      queue: ['k1', 'k2', 'k3', 'k5', 'k7'],
      learned: (id) => id !== 'k7',
      cards,
      entries,
      template: SPANISH,
      seed: 'tag',
    });
    expect(round).not.toBeNull();
    expect(round!.words.map((card) => card.cardId).sort()).toEqual(['k1', 'k3', 'k5']);
    expect(new Set(round!.meanings.map((card) => card.meaning))).toEqual(new Set(['trinken', 'essen', 'Baum']));
    expect(
      matchingRoundOf({
        queue: ['k1', 'k7'],
        learned: (id) => id !== 'k7',
        cards,
        entries,
        template: SPANISH,
        seed: 'tag',
      }),
    ).toBeNull();
  });

  it('zeigt Lücken-Klammern nicht auf der Karte', () => {
    const view = cardViewOf(
      SPANISH,
      new Map([
        ['word', 'beber'],
        ['meaning', 'trinken'],
        ['example', 'Ayer [bebí] agua.'],
      ]),
      'reverse',
    );
    expect(view.back.find((face) => face.key === 'example')?.value).toBe('Ayer bebí agua.');
  });

  it('beschriftet XP und Tagesziel mit Bewertungen und wiedererkannten Karten', () => {
    expect(xpLine(1, 0)).toBe('1 Bewertung heute · +2 XP Languages');
    expect(xpLine(1, 2)).toBe('1 Bewertung heute · 2 wiedererkannt · +4 XP Languages');
    expect(xpLine(0, 3)).toBe('3 wiedererkannt heute · +3 XP Languages');
    expect(doneLine(4, 0)).toBe('4 Bewertungen heute.');
    expect(doneLine(1, 2)).toBe('1 Bewertung, 2 wiedererkannt heute.');
  });
});

describe('Wiedererkennen', () => {
  function store(existing: string[] = []) {
    const writes: [string, RowValues][] = [];
    const queries: unknown[][] = [];
    const writer: LocalWriter = {
      insert: (table, values) => {
        writes.push([table, values]);
        return Promise.resolve(`neu-${writes.length}`);
      },
      update: () => Promise.reject(new Error('nicht erwartet')),
      remove: () => Promise.reject(new Error('nicht erwartet')),
    };
    const database = {
      getAll: <T>(_sql: string, parameters?: unknown[]) => {
        queries.push(parameters ?? []);
        return Promise.resolve((existing.includes(String(parameters?.[0])) ? [{ id: 'alt' }] : []) as T[]);
      },
    };
    return { store: { writer, database }, writes, queries };
  }

  it('schreibt ein Ereignis je Karte und Tag mit fachlichem Schlüssel; ein zweites Mal nicht', async () => {
    const fresh = store();
    expect(await recordRecognition(fresh.store, { cardId: 'karte', method: 'multiple_choice' }, CONTEXT)).toBe(true);
    expect(fresh.writes).toEqual([
      [
        'events',
        {
          type: 'language.card_recognized',
          occurred_at: CONTEXT.now,
          local_day: '2026-12-22',
          dedup_key: 'language.card_recognized:karte:2026-12-22',
          payload: {
            v: 1,
            cardId: 'karte',
            day: '2026-12-22',
            method: 'multiple_choice',
          },
        },
      ],
    ]);
    const again = store(['language.card_recognized:karte:2026-12-22']);
    expect(await recordRecognition(again.store, { cardId: 'karte', method: 'matching' }, CONTEXT)).toBe(false);
    expect(again.writes).toEqual([]);
  });

  it('nimmt wiedererkannte gelernte Karten für heute aus dem Plan; neue zählen nicht', () => {
    const cards: CardRow[] = [
      {
        id: 'k1',
        entry_id: 'e1',
        direction: 'forward',
        created_at: '2026-12-20T10:00:00.000Z',
      },
      {
        id: 'k3',
        entry_id: 'e2',
        direction: 'forward',
        created_at: '2026-12-20T10:01:00.000Z',
      },
      {
        id: 'k5',
        entry_id: 'e3',
        direction: 'forward',
        created_at: '2026-12-20T10:02:00.000Z',
      },
    ];
    // k1 und k3 wurden vorgestern gelernt und sind heute fällig; k5 ist neu.
    const reviews: ReviewRow[] = [
      {
        id: 'r1',
        card_id: 'k1',
        rating: 1,
        method: 'flashcard',
        reviewed_at: '2026-12-20T10:05:00.000Z',
      },
      {
        id: 'r2',
        card_id: 'k3',
        rating: 1,
        method: 'flashcard',
        reviewed_at: '2026-12-20T10:06:00.000Z',
      },
    ];
    const context = {
      now: '2026-12-22T08:00:00.000Z',
      timeZone: 'Europe/Berlin',
    };
    const before = planOf(language({ newCardsPerDay: 1 }), cards, reviews, context);
    expect(before).toMatchObject({
      dueCount: 2,
      newCount: 1,
      recognizedToday: 0,
      goalReached: false,
    });

    const recognitions = [
      { id: 'w1', card_id: 'k1', day: '2026-12-22' },
      { id: 'w2', card_id: 'k5', day: '2026-12-22' },
      { id: 'w3', card_id: 'k3', day: '2026-12-21' },
      { id: 'w4', card_id: null, day: '2026-12-22' },
    ];
    expect(recognitionsOf(recognitions)).toEqual([
      { cardId: 'k1', day: '2026-12-22' },
      { cardId: 'k5', day: '2026-12-22' },
      { cardId: 'k3', day: '2026-12-21' },
    ]);
    const after = planOf(language({ newCardsPerDay: 1 }), cards, reviews, {
      ...context,
      recognitions,
    });
    expect(after).toMatchObject({
      dueCount: 1,
      newCount: 1,
      recognizedToday: 1,
      goalReached: false,
    });
    expect(after.queue).toEqual(['k3', 'k5']);
    // Der Plan der Karte bleibt: Wiedererkennen ändert keinen Termin.
    expect(after.schedules.get('k1')).toEqual(before.schedules.get('k1'));

    const all = [
      { id: 'w1', card_id: 'k1', day: '2026-12-22' },
      { id: 'w5', card_id: 'k3', day: '2026-12-22' },
    ];
    expect(
      planOf(language({ newCardsPerDay: 0 }), cards, reviews, {
        ...context,
        recognitions: all,
      }),
    ).toMatchObject({
      dueCount: 0,
      newCount: 0,
      reviewedToday: 0,
      recognizedToday: 2,
      goalReached: true,
    });
  });
});
