import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { exportableSchemas, singleLineText } from '@shinka/lenses';
import { contractViolations, toContractSchema } from '../src/contract-schema';

function entry(schema: z.ZodType) {
  return { id: 'test.rule.v1', family: 'test.rule', version: 1, schema };
}

describe('Vertragsregeln', () => {
  it('halten alle exportierten Schemas ein', () => {
    for (const schema of exportableSchemas()) {
      expect(contractViolations(toContractSchema(schema)), schema.id).toEqual([]);
    }
  });

  it('weisen Textlängen per min und max zurück', () => {
    const schema = z.strictObject({ title: z.string().min(1).max(80) });
    expect(() => toContractSchema(entry(schema))).toThrow(/minLength[\s\S]*maxLength/);
  });

  it('weisen Formate zurück, deren Prüfung je Validator abweicht', () => {
    const schema = z.strictObject({ mail: z.email() });
    expect(() => toContractSchema(entry(schema))).toThrow(/"format"/);
  });

  it('weisen offene Objekte zurück', () => {
    const schema = z.object({ title: singleLineText(10) });
    expect(() => toContractSchema(entry(schema))).toThrow(/unbekannte Felder/);
  });

  it('weisen Muster mit $ als Textende zurück', () => {
    expect(contractViolations({ type: 'string', pattern: '^[a-z]+$' })).toHaveLength(1);
  });

  it('brechen bei nicht darstellbaren Typen ab, statt sie still zu verlieren', () => {
    const schema = z.strictObject({ at: z.date() });
    expect(() => toContractSchema(entry(schema))).toThrow();
  });
});
