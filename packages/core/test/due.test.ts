import { describe, expect, it } from 'vitest';
import { dueFromColumns, dueOf, dueToColumns, isTimeZone, localDayOf, zonedInstant } from '../src';

const BERLIN = 'Europe/Berlin';

describe('zonedInstant', () => {
  it('rechnet Winter- und Sommerzeit um', () => {
    expect(zonedInstant('2026-12-09', '18:00', BERLIN)).toBe('2026-12-09T17:00:00.000Z');
    expect(zonedInstant('2027-07-01', '18:00', BERLIN)).toBe('2027-07-01T16:00:00.000Z');
    expect(zonedInstant('2026-12-09', '18:00', 'America/New_York')).toBe('2026-12-09T23:00:00.000Z');
    expect(zonedInstant('2026-12-09', '08:30', 'Asia/Tokyo')).toBe('2026-12-08T23:30:00.000Z');
  });

  it('nimmt in der Lücke der Sommerzeit die spätere Uhrzeit', () => {
    const instant = zonedInstant('2027-03-28', '02:30', BERLIN);
    expect(instant).toBe('2027-03-28T01:30:00.000Z');
  });

  it('nimmt bei doppelter Uhrzeit die frühere', () => {
    expect(zonedInstant('2026-10-25', '02:30', BERLIN)).toBe('2026-10-25T00:30:00.000Z');
  });

  it('lehnt ungültige Eingaben ab', () => {
    expect(() => zonedInstant('2026-12-09', '24:00', BERLIN)).toThrow(TypeError);
    expect(() => zonedInstant('9.12.2026', '18:00', BERLIN)).toThrow(TypeError);
    expect(() => zonedInstant('2026-12-09', '18:00', '+01:00')).toThrow(RangeError);
  });
});

describe('localDayOf und isTimeZone', () => {
  it('liefert den Tag in der Zone, nicht in UTC', () => {
    expect(localDayOf('2026-12-08T23:30:00Z', BERLIN)).toBe('2026-12-09');
    expect(localDayOf('2026-12-08T23:30:00Z', 'UTC')).toBe('2026-12-08');
  });

  it('kennt nur IANA-Zonen', () => {
    expect(isTimeZone(BERLIN)).toBe(true);
    expect(isTimeZone('UTC')).toBe(true);
    expect(isTimeZone('America/Argentina/Buenos_Aires')).toBe(true);
    expect(isTimeZone('Mars/Phobos')).toBe(false);
    expect(isTimeZone('+01:00')).toBe(false);
    expect(isTimeZone('CET; DROP TABLE')).toBe(false);
  });
});

describe('dueOf und Spalten', () => {
  it('unterscheidet ohne Termin, ganztägig und Termin', () => {
    expect(dueOf(null, null, BERLIN)).toEqual({ kind: 'none' });
    expect(dueOf('2026-12-09', null, BERLIN)).toEqual({ kind: 'day', day: '2026-12-09' });
    expect(dueOf('2026-12-09', '18:00', BERLIN)).toEqual({
      kind: 'appointment',
      at: '2026-12-09T17:00:00.000Z',
      timeZone: BERLIN,
      day: '2026-12-09',
    });
  });

  it('schreibt die Feldgruppe due vollständig und liest sie zurück', () => {
    for (const due of [dueOf(null, null, BERLIN), dueOf('2026-12-24', null, BERLIN), dueOf('2026-12-24', '19:30', BERLIN)]) {
      const columns = dueToColumns(due);
      expect(Object.keys(columns).sort()).toEqual(['due_at', 'due_on', 'due_tz']);
      expect(dueFromColumns(columns)).toEqual(due);
    }
  });

  it('lehnt halbe oder widersprüchliche Termine ab', () => {
    expect(() => dueFromColumns({ due_on: '2026-12-09', due_at: '2026-12-09T17:00:00Z', due_tz: null })).toThrow(TypeError);
    expect(() => dueFromColumns({ due_on: '2026-12-10', due_at: '2026-12-09T17:00:00Z', due_tz: BERLIN })).toThrow(RangeError);
  });
});
