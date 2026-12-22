/**
 * Alle exportierbaren Schemas an einer Stelle. Aus dieser Liste erzeugt
 * `@shinka/contracts` die JSON Schemas, die Spring Boot identisch prüft (R2).
 */
import type { z } from 'zod';
import { eventPayloads, itemPayloads, questPayloads } from './catalog';
import { vocabPayloads } from './lenses/language';
import { schemaId, type PayloadFamily } from './payload';

export const PAYLOAD_FAMILIES: readonly PayloadFamily[] = [
  ...Object.values(questPayloads),
  ...Object.values(itemPayloads),
  ...Object.values(eventPayloads),
  // Eigene Tabellen des Sprachmoduls (ADR 0024); der Server prüft sie wie Nutzlasten von Quests.
  ...Object.values(vocabPayloads),
];

export interface ExportableSchema {
  /** Etwa `quest.fitness.v1`. */
  readonly id: string;
  readonly family: string;
  readonly version: number;
  readonly schema: z.ZodType;
}

export function exportableSchemas(families: readonly PayloadFamily[] = PAYLOAD_FAMILIES): ExportableSchema[] {
  const result = families.flatMap((family) =>
    family.versions.map((entry) => ({
      id: schemaId(family, entry.version),
      family: family.id,
      version: entry.version,
      schema: entry.schema,
    })),
  );
  const ids = new Set<string>();
  for (const entry of result) {
    if (ids.has(entry.id)) {
      throw new Error(`Schema-ID doppelt vergeben: ${entry.id}`);
    }
    ids.add(entry.id);
  }
  return result.sort((a, b) => a.id.localeCompare(b.id, 'en'));
}
