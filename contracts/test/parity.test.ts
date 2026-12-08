/**
 * Paritätstest TypeScript-Seite (Anforderung R2): Zod als Quelle und Ajv auf dem
 * exportierten JSON Schema müssen jede Beispiel-Nutzlast gleich bewerten.
 * Dieselben Dateien prüft im Backend PayloadSchemaParityTest mit dem Java-Validator.
 */
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { exportableSchemas } from '@shinka/lenses';
import { toContractSchema } from '../src/contract-schema';
import { fixtureIds, loadFixtures } from './fixtures';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const schemas = exportableSchemas();

describe('Beispiel-Nutzlasten', () => {
  it('gibt es für jedes Schema, und keine ohne Schema', () => {
    expect(fixtureIds()).toEqual(schemas.map((entry) => entry.id));
  });
});

describe.each(schemas)('$id', (entry) => {
  const fixtures = loadFixtures(entry.id);
  const validate = ajv.compile(toContractSchema(entry));

  it('hat gültige und ungültige Beispiele', () => {
    expect(fixtures.valid.length).toBeGreaterThan(0);
    expect(fixtures.invalid.length).toBeGreaterThan(0);
  });

  it.each(fixtures.valid.map((payload, index) => [index, payload] as const))(
    'Zod und Ajv akzeptieren gültiges Beispiel %i',
    (_index, payload) => {
      expect(entry.schema.safeParse(payload).success).toBe(true);
      expect(validate(payload), JSON.stringify(validate.errors)).toBe(true);
    },
  );

  it.each(fixtures.invalid)('Zod und Ajv lehnen ab: $why', ({ payload }) => {
    expect(entry.schema.safeParse(payload).success).toBe(false);
    expect(validate(payload)).toBe(false);
  });
});
