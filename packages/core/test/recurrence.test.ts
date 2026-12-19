import { describe, expect, it } from 'vitest';
import { isSupportedRecurrence, nextOccurrence, parseRecurrence } from '../src';

describe('parseRecurrence', () => {
  it('liest die Regeln der Typerkennung', () => {
    expect(parseRecurrence('FREQ=DAILY')).toEqual({ frequency: 'DAILY', interval: 1, byDay: [] });
    expect(parseRecurrence('FREQ=DAILY;INTERVAL=2')).toEqual({ frequency: 'DAILY', interval: 2, byDay: [] });
    expect(parseRecurrence('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR').byDay).toEqual(['MO', 'TU', 'WE', 'TH', 'FR']);
    expect(parseRecurrence('FREQ=MONTHLY').frequency).toBe('MONTHLY');
  });

  it('sortiert Wochentage ab Montag', () => {
    expect(parseRecurrence('FREQ=WEEKLY;BYDAY=FR,MO').byDay).toEqual(['MO', 'FR']);
  });

  it('lehnt alles außerhalb der Teilmenge ab', () => {
    for (const rule of [
      '',
      'FREQ=HOURLY',
      'FREQ=DAILY;COUNT=3',
      'FREQ=DAILY;INTERVAL=0',
      'FREQ=DAILY;INTERVAL=1000',
      'FREQ=DAILY;FREQ=WEEKLY',
      'FREQ=DAILY;BYDAY=MO',
      'FREQ=WEEKLY;BYDAY=XX',
      'FREQ=WEEKLY;BYDAY=MO,MO',
      'FREQ=WEEKLY;BYDAY=1MO',
      'freq=daily',
    ]) {
      expect(isSupportedRecurrence(rule), rule).toBe(false);
      expect(() => parseRecurrence(rule), rule).toThrow(RangeError);
    }
  });
});

describe('nextOccurrence', () => {
  it('täglich und jeden zweiten Tag', () => {
    expect(nextOccurrence('FREQ=DAILY', '2026-12-19', '2026-12-19')).toBe('2026-12-20');
    expect(nextOccurrence('FREQ=DAILY;INTERVAL=2', '2026-12-19', '2026-12-19')).toBe('2026-12-21');
    expect(nextOccurrence('FREQ=DAILY;INTERVAL=2', '2026-12-19', '2026-12-21')).toBe('2026-12-23');
    expect(nextOccurrence('FREQ=DAILY;INTERVAL=2', '2026-12-19', '2026-12-22')).toBe('2026-12-23');
  });

  it('überspringt verpasste Termine', () => {
    // Drei Tage nicht erledigt, heute abgehakt: Der nächste Termin ist morgen.
    expect(nextOccurrence('FREQ=DAILY', '2026-12-16', '2026-12-19')).toBe('2026-12-20');
  });

  it('beginnt nie vor dem ersten Termin', () => {
    expect(nextOccurrence('FREQ=DAILY', '2026-12-24', '2026-12-19')).toBe('2026-12-24');
  });

  it('wöchentlich am Wochentag des ersten Termins', () => {
    // 2026-12-19 ist ein Samstag.
    expect(nextOccurrence('FREQ=WEEKLY', '2026-12-19', '2026-12-19')).toBe('2026-12-26');
    expect(nextOccurrence('FREQ=WEEKLY;INTERVAL=2', '2026-12-19', '2026-12-19')).toBe('2027-01-02');
  });

  it('werktags über das Wochenende', () => {
    const workdays = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    expect(nextOccurrence(workdays, '2026-12-18', '2026-12-18')).toBe('2026-12-21');
    expect(nextOccurrence(workdays, '2026-12-18', '2026-12-21')).toBe('2026-12-22');
  });

  it('jede zweite Woche montags und donnerstags', () => {
    const rule = 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH';
    // Erster Termin Montag, 2026-12-14; die Woche ab 2026-12-21 fällt aus.
    expect(nextOccurrence(rule, '2026-12-14', '2026-12-14')).toBe('2026-12-17');
    expect(nextOccurrence(rule, '2026-12-14', '2026-12-17')).toBe('2026-12-28');
  });

  it('monatlich am selben Tag, ohne Monate ohne diesen Tag', () => {
    expect(nextOccurrence('FREQ=MONTHLY', '2026-12-19', '2026-12-19')).toBe('2027-01-19');
    expect(nextOccurrence('FREQ=MONTHLY', '2027-01-31', '2027-01-31')).toBe('2027-03-31');
    expect(nextOccurrence('FREQ=MONTHLY;INTERVAL=3', '2026-12-19', '2027-01-01')).toBe('2027-03-19');
  });

  it('jährlich, der 29. Februar nur in Schaltjahren', () => {
    expect(nextOccurrence('FREQ=YEARLY', '2026-12-19', '2026-12-19')).toBe('2027-12-19');
    expect(nextOccurrence('FREQ=YEARLY', '2028-02-29', '2028-02-29')).toBe('2032-02-29');
  });

  it('nimmt auch eine gelesene Regel', () => {
    expect(nextOccurrence(parseRecurrence('FREQ=DAILY'), '2026-12-19', '2026-12-19')).toBe('2026-12-20');
  });

  it('lehnt ungültige Tage ab', () => {
    expect(() => nextOccurrence('FREQ=DAILY', '19.12.2026', '2026-12-19')).toThrow(TypeError);
    expect(() => nextOccurrence('FREQ=DAILY', '2026-12-19', '2026-02-30')).toThrow(TypeError);
  });
});
