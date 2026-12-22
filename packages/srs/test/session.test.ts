import { describe, expect, it } from 'vitest';
import {
  answerVariants,
  checkTypedAnswer,
  editDistance,
  entryMastery,
  forecast,
  masteryOf,
  normalizeAnswer,
  planDay,
  previewRatings,
  scheduleCard,
  type ReviewLogEntry,
  type SessionCard,
} from '../src';

const ZONE = 'Europe/Berlin';
let sequence = 0;
function id(prefix: string): string {
  sequence += 1;
  return `0193a5b0-7c00-7000-8000-${prefix}${sequence.toString(16).padStart(12 - prefix.length, '0')}`;
}

function card(entryId: string, direction: SessionCard['direction'], createdAt = '2026-12-01T08:00:00+01:00'): SessionCard {
  return { id: id('ca'), entryId, direction, createdAt };
}

function review(cardId: string, reviewedAt: string, rating: ReviewLogEntry['rating'] = 3): ReviewLogEntry {
  return { id: id('re'), cardId, rating, method: 'flashcard', reviewedAt };
}

describe('planDay', () => {
  it('nimmt neue Karten bis zum Tagespensum, je Eintrag nur eine Richtung', () => {
    const cards = ['e1', 'e2', 'e3'].flatMap((entry) => [card(entry, 'forward'), card(entry, 'reverse')]);
    const plan = planDay({ cards, reviews: [], now: '2026-12-20T09:00:00+01:00', timeZone: ZONE, newCardsPerDay: 2 });
    expect(plan.queue).toEqual([cards[0]!.id, cards[2]!.id]);
    expect(plan).toMatchObject({ newCount: 2, dueCount: 0, reviewedToday: 0, introducedToday: 0, goalReached: false });
  });

  it('lässt die zweite Richtung warten, solange der Eintrag heute schon gelernt wurde', () => {
    const forward = card('e1', 'forward');
    const reverse = card('e1', 'reverse');
    const reviews = [review(forward.id, '2026-12-20T09:00:00+01:00', 4)];
    const today = planDay({ cards: [forward, reverse], reviews, now: '2026-12-20T09:05:00+01:00', timeZone: ZONE, newCardsPerDay: 10 });
    expect(today.queue).toEqual([]);
    expect(today).toMatchObject({ newCount: 0, introducedToday: 1, reviewedToday: 1, goalReached: true });
    const tomorrow = planDay({ cards: [forward, reverse], reviews, now: '2026-12-21T09:00:00+01:00', timeZone: ZONE, newCardsPerDay: 10 });
    expect(tomorrow.queue).toEqual([reverse.id]);
  });

  it('zeigt nach „Nochmal“ erst neue Karten und die Karte wieder, sobald sie fällig ist', () => {
    const first = card('e1', 'forward');
    const second = card('e2', 'forward');
    const again = [review(first.id, '2026-12-20T09:00:00+01:00', 1)];
    const soon = planDay({ cards: [first, second], reviews: again, now: '2026-12-20T09:00:10+01:00', timeZone: ZONE, newCardsPerDay: 5 });
    expect(soon.queue).toEqual([second.id, first.id]);
    expect(soon).toMatchObject({ dueCount: 1, newCount: 1, goalReached: false });
    const later = planDay({ cards: [first, second], reviews: again, now: '2026-12-20T09:05:00+01:00', timeZone: ZONE, newCardsPerDay: 5 });
    expect(later.queue).toEqual([first.id, second.id]);
  });

  it('erreicht das Ziel erst, wenn nichts mehr fällig ist und die neuen Karten durch sind', () => {
    const only = card('e1', 'forward');
    // „Gut“ auf eine neue Karte führt in den zweiten Lernschritt, zehn Minuten später ist sie wieder fällig.
    const reviews = [review(only.id, '2026-12-20T09:00:00+01:00', 3)];
    const plan = planDay({ cards: [only], reviews, now: '2026-12-20T09:02:00+01:00', timeZone: ZONE, newCardsPerDay: 10 });
    expect(plan.dueCount).toBe(1);
    expect(plan.queue).toEqual([only.id]);
    expect(plan.goalReached).toBe(false);
    const done = [...reviews, review(only.id, '2026-12-20T09:11:00+01:00', 3)];
    const after = planDay({ cards: [only], reviews: done, now: '2026-12-20T09:12:00+01:00', timeZone: ZONE, newCardsPerDay: 10 });
    expect(after.schedules.get(only.id)!.phase).toBe('review');
    expect(after).toMatchObject({ dueCount: 0, newCount: 0, reviewedToday: 2, goalReached: true });
  });

  it('erreicht ohne Bewertung heute kein Ziel, auch wenn nichts fällig ist', () => {
    const plan = planDay({ cards: [], reviews: [], now: '2026-12-20T09:00:00+01:00', timeZone: ZONE, newCardsPerDay: 10 });
    expect(plan.goalReached).toBe(false);
  });

  it('gibt in der Bonusrunde weitere neue Karten frei', () => {
    const cards = ['e1', 'e2', 'e3'].map((entry) => card(entry, 'forward'));
    const reviews = [review(cards[0]!.id, '2026-12-20T09:00:00+01:00', 4)];
    const plan = planDay({ cards, reviews, now: '2026-12-20T09:01:00+01:00', timeZone: ZONE, newCardsPerDay: 1 });
    expect(plan).toMatchObject({ newCount: 0, goalReached: true });
    const bonus = planDay({ cards, reviews, now: '2026-12-20T09:01:00+01:00', timeZone: ZONE, newCardsPerDay: 1, bonusNew: 5 });
    expect(bonus.queue).toEqual([cards[1]!.id, cards[2]!.id]);
  });

  it('zählt doppelt eingetroffene Bewertungen und fremde Karten nicht', () => {
    const only = card('e1', 'forward');
    const once = review(only.id, '2026-12-20T09:00:00+01:00', 4);
    const plan = planDay({
      cards: [only],
      reviews: [once, once, review(id('ff'), '2026-12-20T09:00:00+01:00')],
      now: '2026-12-20T09:01:00+01:00',
      timeZone: ZONE,
      newCardsPerDay: 10,
    });
    expect(plan).toMatchObject({ reviewedToday: 1, introducedToday: 1 });
    expect(plan.schedules.get(only.id)!.reviewCount).toBe(1);
  });

  it('ergibt auf zwei Geräten mit denselben Bewertungen in anderer Reihenfolge denselben Plan', () => {
    const cards = ['e1', 'e2'].map((entry) => card(entry, 'forward'));
    const reviews = [
      review(cards[0]!.id, '2026-12-19T09:00:00+01:00', 3),
      review(cards[0]!.id, '2026-12-19T09:11:00+01:00', 3),
      review(cards[1]!.id, '2026-12-20T08:00:00+01:00', 1),
    ];
    const input = { cards, now: '2026-12-20T09:00:00+01:00', timeZone: ZONE, newCardsPerDay: 5 };
    const a = planDay({ ...input, reviews });
    const b = planDay({ ...input, reviews: [...reviews].reverse() });
    expect(b.queue).toEqual(a.queue);
    expect([...b.schedules.values()]).toEqual([...a.schedules.values()]);
  });

  it('zählt den Tag in der Zone des Profils', () => {
    const only = card('e1', 'forward');
    // 22:30 UTC ist in Berlin 23:30 am selben Tag; eine Stunde später ist dort schon der nächste.
    const lateEvening = [review(only.id, '2026-12-20T22:30:00Z', 4)];
    const berlin = planDay({ cards: [only], reviews: lateEvening, now: '2026-12-20T23:30:00Z', timeZone: ZONE, newCardsPerDay: 1 });
    expect(berlin).toMatchObject({ today: '2026-12-21', reviewedToday: 0, introducedToday: 0 });
    const utc = planDay({ cards: [only], reviews: lateEvening, now: '2026-12-20T23:30:00Z', timeZone: 'UTC', newCardsPerDay: 1 });
    expect(utc).toMatchObject({ today: '2026-12-20', reviewedToday: 1, introducedToday: 1 });
  });

  it('lehnt ein ungültiges Tagespensum ab', () => {
    expect(() => planDay({ cards: [], reviews: [], now: '2026-12-20T09:00:00+01:00', timeZone: ZONE, newCardsPerDay: -1 })).toThrow(RangeError);
  });
});

describe('previewRatings', () => {
  it('liefert je Bewertung einen späteren Termin, Leicht am spätesten', () => {
    const only = card('e1', 'forward');
    const now = '2026-12-20T09:00:00+01:00';
    const preview = previewRatings(only.id, only.createdAt, [], now);
    const ms = (rating: 1 | 2 | 3 | 4) => Date.parse(preview[rating]);
    expect(ms(1)).toBeGreaterThan(Date.parse(now));
    expect(ms(1)).toBeLessThanOrEqual(ms(2));
    expect(ms(2)).toBeLessThanOrEqual(ms(3));
    expect(ms(3)).toBeLessThan(ms(4));
  });
});

describe('forecast und Stufen', () => {
  it('zählt fällige Karten der nächsten sieben Tage, ohne heute und ohne neue', () => {
    const cards = ['e1', 'e2', 'e3'].map((entry) => card(entry, 'forward', '2026-12-10T08:00:00+01:00'));
    const learned = [review(cards[0]!.id, '2026-12-19T09:00:00+01:00', 4), review(cards[1]!.id, '2026-12-19T09:00:00+01:00', 4)];
    const plan = planDay({ cards, reviews: learned, now: '2026-12-20T09:00:00+01:00', timeZone: ZONE, newCardsPerDay: 0 });
    const days = forecast(plan.schedules.values(), plan.today, ZONE);
    expect(days).toHaveLength(7);
    expect(days[0]!.day).toBe('2026-12-21');
    expect(days.reduce((sum, day) => sum + day.count, 0)).toBe(2);
  });

  it('ordnet Stufen nach Phase und Stabilität und nimmt für ein Wort die niedrigste', () => {
    const fresh = scheduleCard('0193a5b0-7c00-7000-8000-00000000ab01', '2026-12-01T08:00:00+01:00', []);
    expect(masteryOf(fresh)).toBe('new');
    expect(masteryOf({ ...fresh, phase: 'relearning' })).toBe('learning');
    expect(masteryOf({ ...fresh, phase: 'review', stability: 4 })).toBe('familiar');
    expect(masteryOf({ ...fresh, phase: 'review', stability: 30 })).toBe('mastered');
    expect(entryMastery([{ ...fresh, phase: 'review', stability: 30 }, { ...fresh, phase: 'review', stability: 4 }])).toBe('familiar');
    expect(entryMastery([])).toBe('new');
  });
});

describe('Eintippen', () => {
  const spanish = { locale: 'es', ignoreMarks: true };

  it('vergleicht ohne Groß- und Kleinschreibung, Leerzeichen und Satzzeichen am Rand', () => {
    expect(normalizeAnswer('  ¡Hola,  Mundo! ', { locale: 'es', ignoreMarks: false })).toBe('hola, mundo');
    expect(checkTypedAnswer('Beber', ['beber'], spanish)).toBe('correct');
  });

  it('ignoriert auf Wunsch Akzente; sonst ist ein Akzent ein Tippfehler', () => {
    expect(checkTypedAnswer('cancion', ['canción'], spanish)).toBe('correct');
    expect(checkTypedAnswer('cancion', ['canción'], { locale: 'es', ignoreMarks: false })).toBe('typo');
  });

  it('erkennt Tippfehler nach Länge des Wortes und Falsches', () => {
    expect(checkTypedAnswer('bebr', ['beber'], spanish)).toBe('typo');
    expect(checkTypedAnswer('bbeer', ['beber'], spanish)).toBe('typo');
    expect(checkTypedAnswer('comer', ['beber'], spanish)).toBe('wrong');
    expect(checkTypedAnswer('no', ['yo'], spanish)).toBe('wrong');
    expect(checkTypedAnswer('', ['beber'], spanish)).toBe('wrong');
    expect(editDistance('ab', 'ba')).toBe(1);
  });

  it('nimmt Varianten mit Komma, Schrägstrich und ohne Klammerteil an', () => {
    expect(answerVariants('acordarse (de), recordar')).toEqual(['acordarse (de)', 'acordarse', 'recordar']);
    expect(checkTypedAnswer('recordar', ['acordarse (de), recordar'], spanish)).toBe('correct');
    expect(checkTypedAnswer('acordarse', ['acordarse (de)'], spanish)).toBe('correct');
  });

  it('vereinheitlicht im Arabischen Vokalzeichen, Alef-Formen und Tatweel', () => {
    const arabic = { locale: 'ar', ignoreMarks: true };
    expect(checkTypedAnswer('كتاب', ['كِتَاب'], arabic)).toBe('correct');
    expect(checkTypedAnswer('اكل', ['أكل'], arabic)).toBe('correct');
    expect(checkTypedAnswer('كـتاب', ['كتاب'], arabic)).toBe('correct');
  });

  it('lässt japanische Stimmhaftigkeitszeichen stehen und nimmt die Lesung als Antwort', () => {
    const japanese = { locale: 'ja', ignoreMarks: true };
    expect(normalizeAnswer('がっこう', japanese)).toBe('がっこう');
    expect(checkTypedAnswer('かっこう', ['学校', 'がっこう'], japanese)).toBe('typo');
    expect(checkTypedAnswer('がっこう', ['学校', 'がっこう'], japanese)).toBe('correct');
  });

  it('beachtet die Groß- und Kleinschreibung der Sprache', () => {
    expect(normalizeAnswer('İSTANBUL', { locale: 'tr', ignoreMarks: false })).toBe('istanbul');
  });
});
