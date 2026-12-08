import { describe, expect, it, vi } from 'vitest';
import {
  compareReviews,
  dailyQueue,
  isDue,
  ratingForTypedAnswer,
  retrievability,
  scheduleCard,
  type ReviewLogEntry,
} from '../src';

const CARD = '0193a5b0-7c00-7000-8000-00000000ca01';
const OTHER_CARD = '0193a5b0-7c00-7000-8000-00000000ca02';
const CREATED = '2026-12-01T08:00:00+01:00';

let sequence = 0;
function review(reviewedAt: string, rating: ReviewLogEntry['rating'], cardId = CARD): ReviewLogEntry {
  sequence += 1;
  return {
    id: `0193a5b0-7c00-7000-8000-${sequence.toString(16).padStart(12, '0')}`,
    cardId,
    rating,
    method: 'flashcard',
    reviewedAt,
  };
}

const history = [
  review('2026-12-01T08:05:00+01:00', 3),
  review('2026-12-01T08:20:00+01:00', 3),
  review('2026-12-03T07:40:00+01:00', 3),
  review('2026-12-08T19:10:00+01:00', 4),
];

describe('scheduleCard', () => {
  it('lässt eine neue Karte sofort fällig sein', () => {
    const schedule = scheduleCard(CARD, CREATED, []);
    expect(schedule.phase).toBe('new');
    expect(schedule.due).toBe(new Date(CREATED).toISOString());
    expect(schedule.reviewCount).toBe(0);
  });

  it('schiebt den Termin nach einer guten Bewertung in die Zukunft', () => {
    const first = history[0]!;
    const schedule = scheduleCard(CARD, CREATED, [first]);
    expect(Date.parse(schedule.due)).toBeGreaterThan(Date.parse(first.reviewedAt));
    expect(schedule.reps).toBe(1);
    expect(schedule.lastReview).toBe(new Date(first.reviewedAt).toISOString());
  });

  it('liefert unabhängig von der Eintreffreihenfolge denselben Zustand', () => {
    const expected = scheduleCard(CARD, CREATED, history);
    const shuffled = [history[3]!, history[1]!, history[0]!, history[2]!];
    expect(scheduleCard(CARD, CREATED, shuffled)).toEqual(expected);
    expect(scheduleCard(CARD, CREATED, [...history].reverse())).toEqual(expected);
  });

  it('zählt eine mehrfach synchronisierte Bewertung genau einmal', () => {
    const once = scheduleCard(CARD, CREATED, history);
    const twice = scheduleCard(CARD, CREATED, [...history, ...history]);
    expect(twice).toEqual(once);
    expect(twice.reviewCount).toBe(4);
  });

  it('übernimmt Bewertungen von zwei Geräten ohne Verlust', () => {
    const phone = [history[0]!, history[1]!];
    const laptop = [history[2]!, history[3]!];
    const merged = scheduleCard(CARD, CREATED, [...laptop, ...phone]);
    expect(merged.reviewCount).toBe(4);
    expect(merged).toEqual(scheduleCard(CARD, CREATED, history));
  });

  it('übergeht Bewertungen anderer Karten', () => {
    const withForeign = [...history, review('2026-12-08T19:30:00+01:00', 1, OTHER_CARD)];
    expect(scheduleCard(CARD, CREATED, withForeign)).toEqual(scheduleCard(CARD, CREATED, history));
  });

  it('zählt ein Vergessen als Lapsus und lernt die Karte neu', () => {
    const forgotten = scheduleCard(CARD, CREATED, [...history, review('2026-12-20T09:00:00+01:00', 1)]);
    expect(forgotten.lapses).toBe(1);
    expect(forgotten.phase).toBe('relearning');
  });

  it('plant bei höherer Ziel-Behaltensquote kürzere Abstände', () => {
    const strict = scheduleCard(CARD, CREATED, history, { desiredRetention: 0.95 });
    const relaxed = scheduleCard(CARD, CREATED, history, { desiredRetention: 0.85 });
    expect(Date.parse(strict.due)).toBeLessThan(Date.parse(relaxed.due));
  });

  it('kommt ohne Zufall aus, damit alle Geräte dieselben Termine zeigen', () => {
    const random = vi.spyOn(Math, 'random');
    scheduleCard(CARD, CREATED, history);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('lehnt ungültige Eingaben ab', () => {
    expect(() => scheduleCard(CARD, CREATED, [{ ...history[0]!, rating: 5 as never }])).toThrow(RangeError);
    expect(() => scheduleCard(CARD, CREATED, [{ ...history[0]!, reviewedAt: 'gestern' }])).toThrow(TypeError);
    expect(() => scheduleCard(CARD, 'irgendwann', [])).toThrow(TypeError);
    expect(() => scheduleCard(CARD, CREATED, [], { desiredRetention: 0.5 })).toThrow(RangeError);
  });
});

describe('compareReviews', () => {
  it('ordnet nach Zeitpunkt und bei Gleichstand nach ID', () => {
    const a = { ...history[0]!, id: 'b' };
    const b = { ...history[0]!, id: 'a' };
    expect([a, b].sort(compareReviews).map((entry) => entry.id)).toEqual(['a', 'b']);
  });
});

describe('isDue und retrievability', () => {
  it('meldet eine Karte erst zum Termin als fällig', () => {
    const schedule = scheduleCard(CARD, CREATED, history);
    const before = new Date(Date.parse(schedule.due) - 60_000).toISOString();
    expect(isDue(schedule, before)).toBe(false);
    expect(isDue(schedule, schedule.due)).toBe(true);
  });

  it('sinkt mit der Zeit und liegt am Termin nahe der Ziel-Behaltensquote', () => {
    const schedule = scheduleCard(CARD, CREATED, history);
    const atReview = retrievability(schedule, schedule.lastReview!);
    const atDue = retrievability(schedule, schedule.due);
    expect(atReview).toBeGreaterThan(atDue);
    expect(atDue).toBeGreaterThan(0.85);
    expect(atDue).toBeLessThan(0.95);
    expect(retrievability(scheduleCard(CARD, CREATED, []), CREATED)).toBe(0);
  });
});

describe('ratingForTypedAnswer', () => {
  it('bewertet Eintippen wie im Konzept', () => {
    expect(ratingForTypedAnswer('correct')).toBe(3);
    expect(ratingForTypedAnswer('typo')).toBe(2);
    expect(ratingForTypedAnswer('wrong')).toBe(1);
  });
});

describe('dailyQueue', () => {
  const now = '2026-12-10T08:00:00+01:00';
  const learned = scheduleCard(CARD, CREATED, history.slice(0, 2));
  const fresh = ['0193a5b0-7c00-7000-8000-00000000cb03', '0193a5b0-7c00-7000-8000-00000000cb01', '0193a5b0-7c00-7000-8000-00000000cb02'].map(
    (id) => scheduleCard(id, CREATED, []),
  );

  it('nimmt alle fälligen und neue Karten bis zum Tagespensum', () => {
    const queue = dailyQueue([learned, ...fresh], now, 2);
    expect(queue.due.map((schedule) => schedule.cardId)).toEqual([CARD]);
    expect(queue.fresh.map((schedule) => schedule.cardId)).toEqual([
      '0193a5b0-7c00-7000-8000-00000000cb01',
      '0193a5b0-7c00-7000-8000-00000000cb02',
    ]);
  });

  it('rechnet heute schon gelernte neue Karten an', () => {
    expect(dailyQueue(fresh, now, 2, 1).fresh).toHaveLength(1);
    expect(dailyQueue(fresh, now, 2, 5).fresh).toHaveLength(0);
    expect(() => dailyQueue(fresh, now, -1)).toThrow(RangeError);
  });
});
