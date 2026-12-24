import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_EVENT_TYPES,
  dayRecordsOf,
  isoWeekOf,
  previousIsoWeek,
  restDaysOf,
  rhythmStreak,
  summarizeWeeks,
  type DayRecord,
} from '../src';

function week(days: string[], restDays: string[] = []): DayRecord[] {
  return [
    ...days.map((day) => ({ day, active: true, restDay: false })),
    ...restDays.map((day) => ({ day, active: false, restDay: true })),
  ];
}

describe('ISO-Wochen', () => {
  it('ordnet Tage nach ISO 8601 zu, auch am Jahreswechsel', () => {
    expect(isoWeekOf('2026-12-08')).toBe('2026-W50');
    expect(isoWeekOf('2026-01-01')).toBe('2026-W01');
    expect(isoWeekOf('2027-01-01')).toBe('2026-W53');
    expect(isoWeekOf('2025-12-29')).toBe('2026-W01');
  });

  it('findet die Vorwoche über den Jahreswechsel', () => {
    expect(previousIsoWeek('2026-W50')).toBe('2026-W49');
    expect(previousIsoWeek('2027-W01')).toBe('2026-W53');
    expect(previousIsoWeek('2026-W01')).toBe('2025-W52');
  });
});

describe('Wochenrhythmus', () => {
  it('zählt Rasttage wie aktive Tage', () => {
    const summaries = summarizeWeeks(
      week(['2026-11-30', '2026-12-01', '2026-12-02'], ['2026-12-03', '2026-12-04']),
    );
    expect(summaries.get('2026-W49')).toEqual({ week: '2026-W49', countedDays: 5, reached: true });
  });

  it('lässt sich durch einen verpassten Tag nicht unterbrechen', () => {
    const days = week(['2026-11-30', '2026-12-01', '2026-12-03', '2026-12-04', '2026-12-06']);
    expect(summarizeWeeks(days).get('2026-W49')?.reached).toBe(true);
  });

  it('zählt die Serie in Wochen und wertet die laufende Woche nicht als Abbruch', () => {
    const days = [
      ...week(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']),
      ...week(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']),
      ...week(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']),
      ...week(['2026-12-07']),
    ];
    const summaries = summarizeWeeks(days);
    expect(rhythmStreak(summaries, '2026-W50')).toBe(3);
  });

  it('beginnt nach einer verfehlten Woche neu', () => {
    const days = [
      ...week(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']),
      ...week(['2026-11-23']),
      ...week(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']),
    ];
    expect(rhythmStreak(summarizeWeeks(days), '2026-W50')).toBe(1);
  });

  it('lehnt Ziele außerhalb von 1 bis 7 Tagen ab', () => {
    expect(() => summarizeWeeks([], 0)).toThrow(RangeError);
    expect(() => summarizeWeeks([], 8)).toThrow(RangeError);
  });
});

describe('Rasttage', () => {
  const change = (id: string, day: string, rest: boolean, occurredAt: string) => ({ id, day, rest, occurredAt });

  it('nimmt je Tag die zuletzt eingetragene Änderung, auch über Zeitzonen', () => {
    const changes = [
      change('a', '2026-12-24', true, '2026-12-24T09:00:00+01:00'),
      change('b', '2026-12-24', false, '2026-12-24T09:30:00+01:00'),
      change('c', '2026-12-23', true, '2026-12-23T20:00:00+01:00'),
      // 07:30 UTC liegt nach 08:00 MEZ, also 07:00 UTC: Die Rast gilt.
      change('d', '2026-12-22', false, '2026-12-22T08:00:00+01:00'),
      change('e', '2026-12-22', true, '2026-12-22T07:30:00Z'),
    ];
    expect([...restDaysOf(changes)].sort()).toEqual(['2026-12-22', '2026-12-23']);
  });

  it('entscheidet bei gleicher Zeit nach der größeren ID, unabhängig von der Reihenfolge', () => {
    const at = '2026-12-24T09:00:00Z';
    const one = change('0193a5b0-0000-7000-8000-000000000001', '2026-12-24', true, at);
    const two = change('0193a5b0-0000-7000-8000-000000000002', '2026-12-24', false, at);
    expect(restDaysOf([one, two]).size).toBe(0);
    expect(restDaysOf([two, one]).size).toBe(0);
  });

  it('zählt einen Rasttag wie einen aktiven Tag, einen Tag mit beidem einmal', () => {
    const records = dayRecordsOf(['2026-12-21', '2026-12-22', '2026-12-23'], ['2026-12-23', '2026-12-24']);
    expect(records).toEqual([
      { day: '2026-12-21', active: true, restDay: false },
      { day: '2026-12-22', active: true, restDay: false },
      { day: '2026-12-23', active: true, restDay: true },
      { day: '2026-12-24', active: false, restDay: true },
    ]);
    expect(summarizeWeeks(records).get('2026-W52')).toEqual({ week: '2026-W52', countedDays: 4, reached: false });
  });

  it('macht einen Tag nur durch Fortschritt aktiv, nicht durch den Rasttag selbst', () => {
    expect(ACTIVITY_EVENT_TYPES).not.toContain('rhythm.rest_day_set');
    expect(ACTIVITY_EVENT_TYPES).toContain('quest.completed');
    expect(ACTIVITY_EVENT_TYPES).toContain('focus.session_completed');
  });
});
