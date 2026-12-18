import { compareStamps, parseStamp } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import { DeviceClock } from '../src';

const DEVICE = '0193a5b0-7c00-7000-8000-00000000d001';

describe('Uhr des Geräts', () => {
  it('stempelt mit Serverzeit, wenn die Geräteuhr nachgeht', () => {
    const deviceNow = Date.parse('2026-12-18T09:00:00Z');
    const clock = new DeviceClock(DEVICE, () => deviceNow);
    clock.alignWithServer('2026-12-18T09:02:00Z');
    expect(parseStamp(clock.next())?.wallMs).toBe(deviceNow + 120_000);
  });

  it('läuft nie rückwärts und zählt bei gleicher Zeit weiter', () => {
    let now = Date.parse('2026-12-18T09:00:00Z');
    const clock = new DeviceClock(DEVICE, () => now);
    const first = clock.next();
    now -= 5_000;
    const second = clock.next();
    expect(compareStamps(second, first)).toBeGreaterThan(0);
  });

  it('lehnt eine Serverzeit ab, die kein Zeitpunkt ist', () => {
    expect(() => new DeviceClock(DEVICE).alignWithServer('gestern')).toThrow(TypeError);
  });
});
