import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEDUP_KEY_TEMPLATES, dedupKeyFields, EVENT_TYPES } from '@shinka/core';
import { eventPayloads, exportableSchemas, itemPayloads, LENS_MODULES, LENSES } from '../src';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const LENS_FOLDERS = join(SRC, 'lenses');

/** Alle Dateien, in denen Schemas entstehen: jede Lens, die geteilten Arten und die Bausteine. */
const SCHEMA_SOURCES = [
  ...readdirSync(join(SRC, 'lenses'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name)),
  ...readdirSync(join(SRC, 'shared')).map((name) => join(SRC, 'shared', name)),
  join(SRC, 'primitives.ts'),
];

/**
 * Zod-Funktionen ohne verlustfreie Entsprechung in JSON Schema. Sie würden im
 * Export still verschwinden; Java würde dann andere Nutzlasten annehmen (R2).
 */
const FORBIDDEN_ZOD_APIS = [
  '.refine(',
  '.superRefine(',
  '.check(',
  '.transform(',
  '.preprocess(',
  '.pipe(',
  '.default(',
  '.prefault(',
  '.catch(',
  '.overwrite(',
  'z.custom',
  'z.date(',
  'z.bigint(',
  'z.coerce',
  'z.email(',
  'z.url(',
  'z.uuid(',
];

describe('Lens-Schemas', () => {
  it('nutzen keine Zod-Funktionen, die beim Export verloren gingen', () => {
    const offenders: string[] = [];
    for (const file of SCHEMA_SOURCES) {
      const source = readFileSync(file, 'utf8');
      for (const api of FORBIDDEN_ZOD_APIS) {
        if (source.includes(api)) {
          offenders.push(`${relative(SRC, file)}: ${api}`);
        }
      }
    }
    expect(SCHEMA_SOURCES.length).toBeGreaterThan(5);
    expect(offenders).toEqual([]);
  });

  it('vergeben jede Schema-ID genau einmal', () => {
    const ids = exportableSchemas().map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('kennen nur Elementarten, für die es ein Schema gibt', () => {
    for (const lens of Object.values(LENSES)) {
      for (const kind of lens.itemKinds) {
        expect(itemPayloads[kind]).toBeDefined();
      }
    }
  });
});

describe('Lens-Katalog', () => {
  it('führt jede Lens in einem eigenen Ordner, und jeder Ordner ist eingetragen', () => {
    const folders = readdirSync(LENS_FOLDERS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(folders).toEqual(Object.keys(LENS_MODULES).sort());
  });

  it('trägt jede Lens unter ihrer eigenen ID ein', () => {
    for (const [key, module] of Object.entries(LENS_MODULES)) {
      expect(module.id).toBe(key);
      expect(LENSES[key as keyof typeof LENSES].id).toBe(key);
    }
  });
});

describe('Fachliche Schlüssel', () => {
  it('verweisen nur auf Pflichtfelder der Ereignis-Nutzlast', () => {
    for (const type of EVENT_TYPES) {
      const template = DEDUP_KEY_TEMPLATES[type];
      if (template === null) {
        continue;
      }
      const shape = (eventPayloads[type].current as unknown as { shape: Record<string, { safeParse(v: unknown): { success: boolean } }> }).shape;
      for (const field of dedupKeyFields(template)) {
        expect(shape[field], `${type}.${field}`).toBeDefined();
        expect(shape[field]?.safeParse(undefined).success, `${type}.${field} darf nicht optional sein`).toBe(false);
      }
    }
  });
});

