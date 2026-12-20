import { describe, expect, it } from 'vitest';
import { dedupKeyFor, xpByStat, type AnyDomainEvent, type EventId, type UserId } from '@shinka/core';
import {
  activityLevel,
  FOCUS_MINUTES,
  focusSessionEvent,
  heatmapOf,
  heatmapStart,
  HEATMAP_WEEKS,
  stepCompletedEvent,
  storyPointsOfWeek,
  weekStartOf,
} from '../src';

const QUEST = '0193d0b0-0000-7000-8000-000000000001';
const STEP = '0193d0b0-0000-7000-8000-000000000002';
const CONTEXT = { now: '2026-12-20T22:30:00.000Z', timeZone: 'Europe/Berlin' };

function domain(event: { type: AnyDomainEvent['type']; occurredAt: string; localDay: string; dedupKey: string | null; payload: unknown }, n: number): AnyDomainEvent {
  return {
    id: `0193d0b0-0000-7000-8000-00000000100${n}` as EventId,
    userId: QUEST as UserId,
    type: event.type,
    occurredAt: event.occurredAt,
    localDay: event.localDay,
    dedupKey: event.dedupKey,
    payload: event.payload,
  } as AnyDomainEvent;
}

describe('stepCompletedEvent', () => {
  it('trägt die ID des Schritts im Schlüssel und bringt 20 DEV genau einmal', () => {
    const event = stepCompletedEvent(QUEST, STEP, CONTEXT);
    expect(event).toEqual({
      type: 'dev.step_completed',
      occurredAt: CONTEXT.now,
      localDay: '2026-12-20',
      dedupKey: `dev.step_completed:${STEP}`,
      payload: { v: 1, questId: QUEST, itemId: STEP },
    });
    expect(dedupKeyFor('dev.step_completed', event.payload)).toBe(event.dedupKey);
    // Wieder geöffnet und erneut abgehakt, auch im nächsten Termin: derselbe Schlüssel, keine neuen XP.
    const again = stepCompletedEvent(QUEST, STEP, { ...CONTEXT, now: '2026-12-27T10:00:00.000Z' });
    expect(xpByStat([domain(event, 1), domain(again, 2)]).DEV).toBe(20);
  });
});

describe('focusSessionEvent', () => {
  it('hält die gelaufenen ganzen Minuten fest, ohne Schlüssel und ohne XP', () => {
    const event = focusSessionEvent(QUEST, 25, CONTEXT)!;
    expect(event).toEqual({
      type: 'focus.session_completed',
      occurredAt: CONTEXT.now,
      localDay: '2026-12-20',
      dedupKey: null,
      payload: { v: 1, questId: QUEST, minutes: 25 },
    });
    expect(focusSessionEvent(null, 12.9, CONTEXT)!.payload).toEqual({ v: 1, questId: null, minutes: 12 });
    expect(xpByStat([domain(event, 1), domain(event, 2)])).toMatchObject({ DEV: 0, FIT: 0, LNG: 0, KNW: 0 });
  });

  it('hält unter einer Minute nichts fest und begrenzt auf 600 Minuten', () => {
    expect(focusSessionEvent(QUEST, 0.9, CONTEXT)).toBeNull();
    expect(focusSessionEvent(QUEST, Number.NaN, CONTEXT)).toBeNull();
    expect(focusSessionEvent(QUEST, 900, CONTEXT)!.payload.minutes).toBe(600);
    expect(FOCUS_MINUTES).toEqual([25, 50]);
  });
});

describe('Aktivitäts-Heatmap', () => {
  it('beginnt am Montag vor 15 Wochen und endet in der laufenden Woche', () => {
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14');
    expect(heatmapStart('2026-12-20')).toBe('2026-08-31');
    const grid = heatmapOf(new Map(), '2026-12-16');
    expect(grid).toHaveLength(HEATMAP_WEEKS);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid[0]![0]!.day).toBe('2026-08-31');
    expect(grid[15]![2]).toEqual({ day: '2026-12-16', count: 0, level: 0 });
    // Donnerstag bis Sonntag liegen noch in der Zukunft.
    expect(grid[15]!.slice(3).map((cell) => cell.level)).toEqual([null, null, null, null]);
  });

  it('stuft die Anzahl wie der Prototyp ab', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 20].map(activityLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
    const grid = heatmapOf(new Map([['2026-12-15', 3], ['2026-09-01', 9]]), '2026-12-20');
    expect(grid[15]![1]).toEqual({ day: '2026-12-15', count: 3, level: 2 });
    expect(grid[0]![1]).toEqual({ day: '2026-09-01', count: 9, level: 4 });
  });
});

describe('storyPointsOfWeek', () => {
  it('zählt die Punkte der in dieser Woche abgehakten Dev-Quests, jedes Abhaken einmal', () => {
    const completions = [
      { dedupKey: 'quest.completed:a:once', localDay: '2026-12-14', storyPoints: 5 },
      { dedupKey: 'quest.completed:a:once', localDay: '2026-12-15', storyPoints: 5 },
      { dedupKey: 'quest.completed:b:2026-12-16', localDay: '2026-12-16', storyPoints: 3 },
      { dedupKey: 'quest.completed:b:2026-12-17', localDay: '2026-12-17', storyPoints: 3 },
      { dedupKey: 'quest.completed:c:once', localDay: '2026-12-20', storyPoints: null },
      { dedupKey: 'quest.completed:d:once', localDay: '2026-12-13', storyPoints: 8 },
      { dedupKey: 'quest.completed:e:once', localDay: '2026-12-21', storyPoints: 8 },
    ];
    expect(storyPointsOfWeek(completions, '2026-12-20')).toBe(11);
    expect(storyPointsOfWeek([], '2026-12-20')).toBe(0);
  });
});
