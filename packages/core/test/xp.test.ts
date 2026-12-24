import { describe, expect, it } from 'vitest';
import {
  createEvent,
  levelFromXp,
  overallLevel,
  questXp,
  xpByStat,
  xpForNextLevel,
  type AnyDomainEvent,
  type StatId,
} from '../src';
import { fixedSource, newEntityId, newUserId } from './helpers';

const user = newUserId();

function questDone(stat: StatId | null, effortMinutes: number, minute: number, source = fixedSource(minute)) {
  const occurredAt = `2026-12-08T${String(8 + Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00Z`;
  return createEvent(
    {
      type: 'quest.completed',
      userId: user,
      occurredAt,
      localDay: '2026-12-08',
      payload: { v: 1, questId: newEntityId(), occurrence: 'once', stat, effortMinutes },
    },
    source,
  );
}

describe('questXp', () => {
  it('gibt 10 XP Basis und 5 XP je volle 15 Minuten', () => {
    expect(questXp(0, 1)).toBe(10);
    expect(questXp(14, 1)).toBe(10);
    expect(questXp(45, 1)).toBe(25);
  });

  it('begrenzt den Aufwandsbonus auf 40 XP', () => {
    expect(questXp(600, 1)).toBe(50);
  });

  it('halbiert die Basis ab der achten Quest eines Tages', () => {
    expect(questXp(0, 7)).toBe(10);
    expect(questXp(0, 8)).toBe(5);
    expect(questXp(30, 9)).toBe(15);
  });
});

describe('xpByStat', () => {
  it('summiert Quest- und Lens-Ereignisse je Stat', () => {
    const quest = newEntityId();
    const events: AnyDomainEvent[] = [
      questDone('DEV', 60, 0),
      createEvent(
        {
          type: 'dev.step_completed',
          userId: user,
          occurredAt: '2026-12-08T09:00:00Z',
          localDay: '2026-12-08',
          payload: { v: 1, questId: quest, itemId: newEntityId() },
        },
        fixedSource(100),
      ),
      createEvent(
        {
          type: 'fitness.set_logged',
          userId: user,
          occurredAt: '2026-12-08T10:00:00Z',
          localDay: '2026-12-08',
          payload: { v: 1, questId: quest, itemId: newEntityId(), reps: 8, weightKg: 80 },
        },
        fixedSource(101),
      ),
      createEvent(
        {
          type: 'language.card_reviewed',
          userId: user,
          occurredAt: '2026-12-08T11:00:00Z',
          localDay: '2026-12-08',
          payload: { v: 1, cardId: newEntityId(), rating: 4, method: 'flashcard' },
        },
        fixedSource(102),
      ),
      createEvent(
        {
          type: 'language.card_recognized',
          userId: user,
          occurredAt: '2026-12-08T11:30:00Z',
          localDay: '2026-12-08',
          payload: { v: 1, cardId: newEntityId(), day: '2026-12-08', method: 'multiple_choice' },
        },
        fixedSource(104),
      ),
      createEvent(
        {
          type: 'knowledge.insight_captured',
          userId: user,
          occurredAt: '2026-12-08T12:00:00Z',
          localDay: '2026-12-08',
          payload: { v: 1, questId: quest, noteId: newEntityId() },
        },
        fixedSource(103),
      ),
      createEvent(
        {
          type: 'rhythm.rest_day_set',
          userId: user,
          occurredAt: '2026-12-08T13:00:00Z',
          localDay: '2026-12-08',
          payload: { v: 1, day: '2026-12-08', rest: true },
        },
        fixedSource(105),
      ),
    ];
    // Eine Bewertung bringt 2 LNG, eine wiedererkannte Karte 1 LNG (ADR 0026); ein Rasttag keine XP (ADR 0027).
    expect(xpByStat(events)).toEqual({ DEV: 30 + 20, FIT: 5, LNG: 2 + 1, KNW: 15, GRW: 0 });
  });

  it('zählt ein doppelt synchronisiertes Ereignis nur einmal', () => {
    const event = questDone('FIT', 30, 0);
    expect(xpByStat([event, event]).FIT).toBe(20);
  });

  it('gibt allgemeinen Quests keine Stat-XP, zählt sie aber für die Tagesregel', () => {
    const events = [
      ...Array.from({ length: 7 }, (_, index) => questDone(null, 0, index)),
      questDone('GRW', 0, 10),
    ];
    expect(xpByStat(events)).toEqual({ DEV: 0, FIT: 0, LNG: 0, KNW: 0, GRW: 5 });
  });
});

describe('Stufen', () => {
  it('folgt XP_next(L) = 200 · (L + 1)', () => {
    expect(xpForNextLevel(1)).toBe(400);
    expect(xpForNextLevel(9)).toBe(2000);
    expect(xpForNextLevel(19)).toBe(4000);
  });

  it('beginnt jede Stat auf Stufe 1', () => {
    expect(levelFromXp(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 400 });
  });

  it('erreicht Stufe 10 nach 10.800 XP', () => {
    expect(levelFromXp(10_799).level).toBe(9);
    expect(levelFromXp(10_800)).toEqual({ level: 10, xpIntoLevel: 0, xpForNext: 2200 });
  });

  it('bildet die Gesamtstufe aus der Summe der Stat-Stufen', () => {
    expect(overallLevel({ DEV: 10_800, FIT: 400, LNG: 0, KNW: 0, GRW: 0 })).toBe(10 + 2 + 1 + 1 + 1);
  });
});
