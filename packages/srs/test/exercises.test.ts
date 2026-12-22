import { describe, expect, it } from 'vitest';
import { choiceOptions, clozeOf, matchingRound, planDay, withoutGapMarks, type MatchCard, type ReviewLogEntry, type SessionCard } from '../src';

const ZONE = 'Europe/Berlin';

describe('Lückentext', () => {
  it('nimmt eine Lücke in eckigen Klammern, auch für eine andere Form des Wortes', () => {
    expect(clozeOf('Yo [bebo] agua.', ['beber'], 'es')).toEqual({
      before: 'Yo ',
      after: ' agua.',
      answer: 'bebo',
    });
    // Nur die erste Markierung ist die Lücke; weitere Klammern verschwinden aus dem Satz.
    expect(clozeOf('[Ella] [come] pan.', ['comer'], 'es')).toEqual({
      before: '',
      after: ' come pan.',
      answer: 'Ella',
    });
    expect(clozeOf('Yo [] agua.', ['beber'], 'es')).toBeNull();
    expect(withoutGapMarks('Yo [bebo] agua.')).toBe('Yo bebo agua.');
  });

  it('findet das Wort selbst, als ganzes Wort, ohne Groß- und Kleinschreibung und Akzente', () => {
    expect(clozeOf('Quiero beber agua.', ['beber'], 'es')).toEqual({
      before: 'Quiero ',
      after: ' agua.',
      answer: 'beber',
    });
    expect(clozeOf('El árbol es alto.', ['arbol'], 'es')).toEqual({
      before: 'El ',
      after: ' es alto.',
      answer: 'árbol',
    });
    expect(clozeOf('Beber es sano.', ['beber'], 'es')?.answer).toBe('Beber');
    // „bebe“ steckt in „bebemos“, ist dort aber nicht das ganze Wort.
    expect(clozeOf('Bebemos agua.', ['bebe'], 'es')).toBeNull();
    expect(clozeOf('Yo bebo agua.', ['beber'], 'es')).toBeNull();
  });

  it('nimmt Varianten und Wörter aus mehreren Teilen', () => {
    expect(clozeOf('Wir essen zu Abend.', ['zu Abend essen; zu Abend'], 'de')?.answer).toBe('zu Abend');
    expect(clozeOf('Ich lese ein Buch.', ['das Buch, Buch'], 'de')?.answer).toBe('Buch');
  });

  it('findet im Arabischen das Wort trotz Vokalzeichen im Satz', () => {
    const cloze = clozeOf('هَذَا كِتَابٌ جَدِيدٌ.', ['كتاب'], 'ar');
    expect(cloze?.answer).toBe('كِتَابٌ');
    expect(`${cloze?.before}${cloze?.answer}${cloze?.after}`).toBe('هَذَا كِتَابٌ جَدِيدٌ.');
  });

  it('sucht in Schriften ohne Leerzeichen innerhalb des Satzes', () => {
    expect(clozeOf('私は本を読みます。', ['本'], 'ja')).toEqual({
      before: '私は',
      after: 'を読みます。',
      answer: '本',
    });
    expect(clozeOf('私は本を読みます。', ['雑誌'], 'ja')).toBeNull();
  });
});

describe('Multiple Choice', () => {
  it('stellt die richtige und drei andere Antworten, keine doppelt, gleich bei jedem Aufruf', () => {
    const options = choiceOptions('trinken', ['essen', 'Trinken', 'schlafen', 'essen', 'gehen', 'lesen'], 'karte|2026-12-23');
    expect(options).toHaveLength(4);
    expect(options).toContain('trinken');
    expect(new Set(options!.map((option) => option.toLowerCase())).size).toBe(4);
    expect(choiceOptions('trinken', ['essen', 'Trinken', 'schlafen', 'essen', 'gehen', 'lesen'], 'karte|2026-12-23')).toEqual(options);
  });

  it('braucht drei verschiedene falsche Antworten, sonst keine Aufgabe', () => {
    expect(choiceOptions('trinken', ['essen', 'essen', 'TRINKEN', 'gehen'], 'x')).toBeNull();
    expect(choiceOptions('trinken', ['essen', 'schlafen', 'gehen'], 'x')).toHaveLength(4);
  });

  it('mischt je Karte und Tag anders, nicht immer an derselben Stelle', () => {
    const places = new Set(
      Array.from({ length: 20 }, (_, day) => choiceOptions('richtig', ['a', 'b', 'c', 'd', 'e'], `karte|2026-12-${String(day + 1).padStart(2, '0')}`)!.indexOf('richtig')),
    );
    expect(places.size).toBeGreaterThan(1);
  });
});

describe('Zuordnen', () => {
  const card = (id: string, entryId: string, word: string, meaning: string): MatchCard => ({ cardId: id, entryId, word, meaning });

  it('nimmt bis zu fünf Paare, je Eintrag eins und ohne doppelte Wörter oder Bedeutungen', () => {
    const round = matchingRound(
      [
        card('c1', 'e1', 'beber', 'trinken'),
        card('c2', 'e1', 'beber', 'trinken'),
        card('c3', 'e2', 'comer', 'essen'),
        card('c4', 'e3', 'tomar', 'trinken'),
        card('c5', 'e4', 'leer', 'lesen'),
        card('c6', 'e5', 'dormir', 'schlafen'),
        card('c7', 'e6', 'ir', 'gehen'),
        card('c8', 'e7', 'ver', 'sehen'),
      ],
      'runde',
    );
    expect(round?.words.map((entry) => entry.cardId)).toEqual(['c1', 'c3', 'c5', 'c6', 'c7']);
    expect([...round!.meanings].map((entry) => entry.cardId).sort()).toEqual(['c1', 'c3', 'c5', 'c6', 'c7']);
    expect(round!.meanings.map((entry) => entry.cardId)).not.toEqual(round!.words.map((entry) => entry.cardId));
  });

  it('braucht mindestens zwei Paare', () => {
    expect(matchingRound([card('c1', 'e1', 'beber', 'trinken')], 'runde')).toBeNull();
    expect(matchingRound([card('c1', 'e1', 'beber', 'trinken'), card('c2', 'e2', 'comer', 'essen')], 'runde')?.meanings.map((entry) => entry.cardId)).toEqual(['c2', 'c1']);
  });
});

describe('Wiedererkennen im Tagesplan', () => {
  const forward = (id: string, entryId: string): SessionCard => ({
    id,
    entryId,
    direction: 'forward',
    createdAt: '2026-12-01T08:00:00+01:00',
  });
  const review = (id: string, cardId: string, reviewedAt: string): ReviewLogEntry => ({
    id,
    cardId,
    rating: 3,
    method: 'flashcard',
    reviewedAt,
  });
  const one = forward('0193a5b0-7c00-7000-8000-0000000000c1', 'e1');
  const two = forward('0193a5b0-7c00-7000-8000-0000000000c2', 'e2');
  // Beide Karten wurden vor Tagen gelernt und sind heute fällig.
  const reviews = [
    review('0193a5b0-7c00-7000-8000-0000000000a1', one.id, '2026-12-10T09:00:00+01:00'),
    review('0193a5b0-7c00-7000-8000-0000000000a2', one.id, '2026-12-10T09:11:00+01:00'),
    review('0193a5b0-7c00-7000-8000-0000000000a3', two.id, '2026-12-10T09:00:00+01:00'),
    review('0193a5b0-7c00-7000-8000-0000000000a4', two.id, '2026-12-10T09:11:00+01:00'),
  ];
  const input = {
    cards: [one, two],
    reviews,
    now: '2026-12-23T09:00:00+01:00',
    timeZone: ZONE,
    newCardsPerDay: 0,
  };

  it('zählt eine heute wiedererkannte Karte als erledigt, ohne ihren Plan zu ändern', () => {
    const before = planDay(input);
    expect(before).toMatchObject({
      dueCount: 2,
      recognizedToday: 0,
      goalReached: false,
    });
    const after = planDay({
      ...input,
      recognized: [{ cardId: one.id, day: '2026-12-23' }],
    });
    expect(after.queue).toEqual([two.id]);
    expect(after).toMatchObject({
      dueCount: 1,
      recognizedToday: 1,
      reviewedToday: 0,
      goalReached: false,
    });
    expect(after.schedules.get(one.id)).toEqual(before.schedules.get(one.id));
  });

  it('erreicht das Tagesziel auch nur mit Wiedererkennen; morgen ist die Karte wieder fällig', () => {
    const both = [
      { cardId: one.id, day: '2026-12-23' },
      { cardId: two.id, day: '2026-12-23' },
      // Doppelt gemeldet, etwa von zwei Geräten: zählt einmal.
      { cardId: two.id, day: '2026-12-23' },
    ];
    expect(planDay({ ...input, recognized: both })).toMatchObject({
      dueCount: 0,
      recognizedToday: 2,
      goalReached: true,
    });
    const tomorrow = planDay({
      ...input,
      now: '2026-12-24T09:00:00+01:00',
      recognized: both,
    });
    expect(tomorrow).toMatchObject({
      dueCount: 2,
      recognizedToday: 0,
      goalReached: false,
    });
  });

  it('lässt Wiedererkennen für neue Karten nicht zählen', () => {
    const fresh = forward('0193a5b0-7c00-7000-8000-0000000000c3', 'e3');
    const plan = planDay({
      ...input,
      cards: [one, two, fresh],
      newCardsPerDay: 1,
      recognized: [{ cardId: fresh.id, day: '2026-12-23' }],
    });
    expect(plan).toMatchObject({ newCount: 1, recognizedToday: 0 });
    expect(plan.queue).toContain(fresh.id);
  });
});
