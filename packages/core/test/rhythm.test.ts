import { describe, expect, it } from 'vitest';
import { isoWeekOf, previousIsoWeek, rhythmStreak, summarizeWeeks, type DayRecord } from '../src';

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
