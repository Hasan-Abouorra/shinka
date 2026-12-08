import { describe, expect, it } from 'vitest';
import {
  compareStamps,
  createClock,
  formatStamp,
  isStamp,
  MAX_STAMP_COUNTER,
  observe,
  parseStamp,
  stampOrderExamples,
  tick,
} from '../src';

const PHONE = '0193a5b0-7c00-7000-8000-00000000d001';
const LAPTOP = '0193a5b0-7c00-7000-8000-00000000d002';
const NOW = Date.parse('2026-12-08T17:00:00Z');

describe('Feldstempel', () => {
  it('sortiert als Text nach Wanduhr, Zähler und Geräte-ID', () => {
    const stamps = [
      formatStamp(NOW + 1, 0, PHONE),
      formatStamp(NOW, 2, PHONE),
      formatStamp(NOW, 2, LAPTOP),
      formatStamp(NOW, 10, PHONE),
    ];
    expect([...stamps].sort()).toEqual([stamps[1], stamps[2], stamps[3], stamps[0]]);
    expect(compareStamps(stamps[1]!, stamps[2]!)).toBeLessThan(0);
  });

  it('liest und prüft die Textform', () => {
    const stamp = formatStamp(NOW, 7, PHONE);
    expect(parseStamp(stamp)).toEqual({ wallMs: NOW, counter: 7, deviceId: PHONE });
    expect(isStamp(stamp)).toBe(true);
    expect(isStamp(stamp.toUpperCase())).toBe(false);
    expect(isStamp('2026-12-08T17:00:00Z')).toBe(false);
    expect(() => formatStamp(NOW, MAX_STAMP_COUNTER + 1, PHONE)).toThrow(RangeError);
    expect(() => formatStamp(NOW, 0, 'gerät')).toThrow(TypeError);
  });
});

describe('Hybride Uhr', () => {
  it('läuft nie rückwärts, auch wenn die Wanduhr zurückspringt', () => {
    let clock = createClock(PHONE);
    const first = tick(clock, NOW);
    clock = first.clock;
    const second = tick(clock, NOW - 60_000);
    expect(compareStamps(second.stamp, first.stamp)).toBeGreaterThan(0);
    expect(parseStamp(second.stamp)).toMatchObject({ wallMs: NOW, counter: 1 });
  });

  it('sortiert eine Änderung nach einer gesehenen, auch wenn die eigene Uhr nachgeht', () => {
    const remote = tick(createClock(LAPTOP), NOW + 3_600_000).stamp;
    const phone = observe(createClock(PHONE), remote);
    const local = tick(phone, NOW).stamp;
    expect(compareStamps(local, remote)).toBeGreaterThan(0);
  });

  it('ignoriert ältere Stempel beim Nachziehen', () => {
    const clock = tick(createClock(PHONE), NOW).clock;
    expect(observe(clock, formatStamp(NOW - 1, 50, LAPTOP))).toBe(clock);
  });

  it('springt auf die nächste Millisekunde, wenn der Zähler voll ist', () => {
    const full = { deviceId: PHONE, wallMs: NOW, counter: MAX_STAMP_COUNTER };
    expect(parseStamp(tick(full, NOW).stamp)).toMatchObject({ wallMs: NOW + 1, counter: 0 });
  });
});

describe('Beispiele für die Reihenfolge', () => {
  it('sortiert als Text gleich wie nach Wanduhr, Zähler und Gerät', () => {
    const examples = stampOrderExamples();
    const byParts = [...examples].sort((a, b) => {
      const x = parseStamp(a)!;
      const y = parseStamp(b)!;
      return x.wallMs - y.wallMs || x.counter - y.counter || (x.deviceId < y.deviceId ? -1 : x.deviceId > y.deviceId ? 1 : 0);
    });
    expect(byParts).toEqual(examples);
    expect(new Set(examples).size).toBe(examples.length);
  });
});
