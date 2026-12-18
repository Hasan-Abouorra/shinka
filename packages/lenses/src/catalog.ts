/**
 * Katalog aller Lenses. Eine neue Lens ist ein neuer Ordner unter src/lenses und ein
 * Eintrag in LENS_MODULES; Kern, Server-Code und Datenbankschema bleiben unverändert,
 * der Server erkennt sie an ihren exportierten Schemas (R2). Neue Ereignistypen
 * entstehen dagegen im Kern, weil XP und Fortschritt daraus berechnet werden (ADR 0010).
 */
import { EVENT_TYPES, type EventType, type StatId } from '@shinka/core';
import type { LensModule } from './lens';
import { devLens } from './lenses/dev';
import { fitnessLens } from './lenses/fitness';
import { generalLens } from './lenses/general';
import { knowledgeLens } from './lenses/knowledge';
import { languageLens } from './lenses/language';
import { ritualLens } from './lenses/ritual';
import type { PayloadFamily } from './payload';
import { sharedEventPayloads } from './shared/events';
import { sharedItemPayloads } from './shared/items';

export const LENS_MODULES = {
  dev: devLens,
  fitness: fitnessLens,
  language: languageLens,
  knowledge: knowledgeLens,
  ritual: ritualLens,
  // Zuletzt: Bei Gleichstand gewinnt die frühere Lens, und „Allgemein“ ist der Rückfall.
  general: generalLens,
} as const;

export type LensId = keyof typeof LENS_MODULES;
type Module = (typeof LENS_MODULES)[LensId];

/** Macht aus einer Vereinigung von Objekttypen ihre Schnittmenge, also ein Objekt mit allen Schlüsseln. */
type MergeAll<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer I) => void ? I : never;

/** Fügt die Einträge aller Lenses zusammen; ein doppelter Schlüssel ist ein Programmierfehler. */
function mergeUnique(label: string, parts: readonly { readonly [key: string]: PayloadFamily }[]) {
  const result: { [key: string]: PayloadFamily } = {};
  for (const part of parts) {
    for (const [key, family] of Object.entries(part)) {
      if (key in result) {
        throw new Error(`${label} doppelt definiert: ${key}`);
      }
      result[key] = family;
    }
  }
  return result;
}

const modules: readonly LensModule[] = Object.values(LENS_MODULES);

export const questPayloads = Object.fromEntries(
  Object.entries(LENS_MODULES).map(([id, module]) => [id, module.questPayload]),
) as { readonly [K in LensId]: (typeof LENS_MODULES)[K]['questPayload'] };

export const itemPayloads = mergeUnique('Elementart', [
  sharedItemPayloads,
  ...modules.map((module) => module.items),
]) as typeof sharedItemPayloads & MergeAll<Module['items']>;

export type ItemKind = keyof typeof itemPayloads;

export const eventPayloads = mergeUnique('Ereignis', [
  sharedEventPayloads,
  ...modules.map((module) => module.events as { readonly [key: string]: PayloadFamily }),
]) as { readonly [K in EventType]: PayloadFamily };

for (const type of EVENT_TYPES) {
  if (!(type in eventPayloads)) {
    throw new Error(`Für das Ereignis ${type} gibt es kein Schema`);
  }
}

/** Sicht auf eine Lens, wie App und Verträge sie brauchen. */
export interface LensDefinition {
  readonly id: LensId;
  /** Allgemeine Quests zahlen auf keine Stat ein. */
  readonly stat: StatId | null;
  readonly questPayload: PayloadFamily;
  /** Welche Elemente diese Lens als eigene Zeilen führt. */
  readonly itemKinds: readonly ItemKind[];
}

export const LENSES = Object.fromEntries(
  (Object.keys(LENS_MODULES) as LensId[]).map((id): [LensId, LensDefinition] => {
    const module: LensModule = LENS_MODULES[id];
    const itemKinds = [...module.sharedItems, ...Object.keys(module.items)] as ItemKind[];
    return [id, { id, stat: module.stat, questPayload: module.questPayload, itemKinds }];
  }),
) as { readonly [K in LensId]: LensDefinition & { readonly id: K } };

export function itemFamily(kind: ItemKind): PayloadFamily {
  return itemPayloads[kind];
}
