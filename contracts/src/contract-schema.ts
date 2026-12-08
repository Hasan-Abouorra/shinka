/**
 * Wandelt ein Zod-Schema in den Vertrag für das Backend um (Anforderung R2).
 * Zod bleibt die einzige Quelle; was sich nicht verlustfrei ausdrücken lässt,
 * bricht hier ab statt still zu verschwinden.
 */
import { z } from 'zod';
import type { ExportableSchema } from '@shinka/lenses';

export type JsonSchema = Record<string, unknown>;

export function toContractSchema(entry: ExportableSchema): JsonSchema {
  const generated = z.toJSONSchema(entry.schema, {
    target: 'draft-2020-12',
    unrepresentable: 'throw',
    io: 'input',
  }) as JsonSchema;
  const { $schema: _ignored, ...body } = generated;
  const schema: JsonSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `urn:shinka:schema:${entry.id}`,
    title: entry.id,
    ...body,
  };
  const violations = contractViolations(schema);
  if (violations.length > 0) {
    throw new Error(`${entry.id} ist nicht verlustfrei exportierbar:\n- ${violations.join('\n- ')}`);
  }
  return schema;
}

/** Schlüsselwörter, deren Bedeutung in Zod, Ajv und Java auseinanderläuft. */
const FORBIDDEN_KEYWORDS: Readonly<Record<string, string>> = {
  format: 'Formate sind in Draft 2020-12 nur Hinweise und werden je Validator anders geprüft',
  minLength: 'Längen zählen in Zod UTF-16-Einheiten, in JSON Schema Codepoints; Texte über primitives.ts begrenzen',
  maxLength: 'Längen zählen in Zod UTF-16-Einheiten, in JSON Schema Codepoints; Texte über primitives.ts begrenzen',
  default: 'Standardwerte ändern die Nutzlast in Zod, nicht aber im Backend',
  contentEncoding: 'Inhaltskodierungen werden je Validator anders behandelt',
};

const END = '(?![\\s\\S])';

/** Prüft ein exportiertes Schema rekursiv und liefert alle Verstöße mit Pfad. */
export function contractViolations(schema: unknown, path = '#'): string[] {
  if (Array.isArray(schema)) {
    return schema.flatMap((item, index) => contractViolations(item, `${path}/${index}`));
  }
  if (typeof schema !== 'object' || schema === null) {
    return [];
  }
  const node = schema as Record<string, unknown>;
  const violations: string[] = [];

  for (const [keyword, reason] of Object.entries(FORBIDDEN_KEYWORDS)) {
    if (keyword in node) {
      violations.push(`${path}: "${keyword}" – ${reason}`);
    }
  }
  if (typeof node.pattern === 'string' && !(node.pattern.startsWith('^') && node.pattern.endsWith(END))) {
    violations.push(`${path}: Muster müssen mit ^ beginnen und mit ${END} enden, nicht mit $`);
  }
  if (node.type === 'object' && node.additionalProperties !== false) {
    violations.push(`${path}: Objekte müssen unbekannte Felder ablehnen (z.strictObject)`);
  }
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'object' && value !== null) {
      violations.push(...contractViolations(value, `${path}/${key}`));
    }
  }
  return violations;
}
