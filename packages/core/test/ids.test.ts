import { describe, expect, it } from 'vitest';
import { asUuid, createUuidV7, isUuidV7, timestampOfUuidV7 } from '../src';
import { fixedSource } from './helpers';

describe('UUIDv7', () => {
  it('folgt dem Format aus RFC 9562 mit Version 7 und Variante 10', () => {
    const id = createUuidV7(fixedSource());
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(isUuidV7(id)).toBe(true);
  });

  it('trägt den Zeitstempel in Millisekunden', () => {
    const start = Date.UTC(2026, 11, 8, 7, 20, 0);
    const id = createUuidV7(fixedSource(start));
    expect(timestampOfUuidV7(id)).toBe(start);
  });

  it('sortiert sich als Text nach der Erzeugungszeit', () => {
    const source = fixedSource();
    const ids = Array.from({ length: 50 }, () => createUuidV7(source));
    expect([...ids].sort()).toEqual(ids);
  });

  it('lehnt Zeitstempel außerhalb von 48 Bit ab', () => {
    const tooLate = { now: () => 2 ** 48, randomBytes: () => undefined };
    expect(() => createUuidV7(tooLate)).toThrow(RangeError);
    const negative = { now: () => -1, randomBytes: () => undefined };
    expect(() => createUuidV7(negative)).toThrow(RangeError);
  });

  it('erkennt eine UUIDv4 nicht als UUIDv7', () => {
    const v4 = '3b241101-e2bb-4255-8caf-4136c566a962';
    expect(isUuidV7(v4)).toBe(false);
    expect(() => asUuid(v4)).toThrow(TypeError);
  });
});
