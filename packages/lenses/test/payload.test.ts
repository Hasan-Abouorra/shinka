import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { definePayloadFamily, parsePayload, schemaId } from '../src';

// Eine Testfamilie mit zwei Versionen zeigt, wie ältere Nutzlasten gehoben werden.
const exampleV1 = z.strictObject({ v: z.literal(1), durationMin: z.int().min(1) });
const exampleV2 = z.strictObject({
  v: z.literal(2),
  plannedDurationMinutes: z.int().min(1).max(600),
  focus: z.enum(['strength', 'mobility']).optional(),
});

const example = definePayloadFamily<z.infer<typeof exampleV2>>('test.example', [
  {
    version: 1,
    schema: exampleV1,
    upgrade: (payload) => {
      const old = payload as z.infer<typeof exampleV1>;
      return { v: 2, plannedDurationMinutes: old.durationMin };
    },
  },
  { version: 2, schema: exampleV2 },
]);

describe('definePayloadFamily', () => {
  it('verlangt lückenlose Versionen ab 1', () => {
    expect(() => definePayloadFamily('test.gap', [{ version: 2, schema: exampleV2 }])).toThrow(/lückenlos/);
  });

  it('verlangt eine Migration für jede ältere Version', () => {
    expect(() =>
      definePayloadFamily('test.missing', [
        { version: 1, schema: exampleV1 },
        { version: 2, schema: exampleV2 },
      ]),
    ).toThrow(/braucht eine Migration/);
  });

  it('verbietet eine Migration auf der aktuellen Version', () => {
    expect(() =>
      definePayloadFamily('test.extra', [{ version: 1, schema: exampleV1, upgrade: (p) => p }]),
    ).toThrow(/darf keine Migration/);
  });

  it('bildet Schema-IDs aus Familie und Version', () => {
    expect(schemaId(example, 2)).toBe('test.example.v2');
  });
});

describe('parsePayload', () => {
  it('lässt die aktuelle Version unverändert durch', () => {
    const result = parsePayload(example, { v: 2, plannedDurationMinutes: 45, focus: 'mobility' });
    expect(result).toEqual({
      ok: true,
      payload: { v: 2, plannedDurationMinutes: 45, focus: 'mobility' },
      fromVersion: 2,
    });
  });

  it('hebt eine ältere Nutzlast auf die aktuelle Version', () => {
    const result = parsePayload(example, { v: 1, durationMin: 30 });
    expect(result).toEqual({ ok: true, payload: { v: 2, plannedDurationMinutes: 30 }, fromVersion: 1 });
  });

  it('prüft eine ältere Nutzlast gegen ihre eigene Version', () => {
    const result = parsePayload(example, { v: 1, durationMin: 0 });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatchObject({ kind: 'invalid', version: 1 });
  });

  it('prüft auch das Ergebnis einer Migration', () => {
    const result = parsePayload(example, { v: 1, durationMin: 900 });
    expect(!result.ok && result.error).toMatchObject({ kind: 'invalid', version: 2 });
  });

  it('lehnt unbekannte und fehlende Versionen ab', () => {
    expect(parsePayload(example, { v: 3 })).toEqual({
      ok: false,
      error: { kind: 'unsupported-version', version: 3 },
    });
    expect(parsePayload(example, { plannedDurationMinutes: 30 })).toEqual({
      ok: false,
      error: { kind: 'missing-version' },
    });
    expect(parsePayload(example, null)).toEqual({ ok: false, error: { kind: 'missing-version' } });
  });
});
