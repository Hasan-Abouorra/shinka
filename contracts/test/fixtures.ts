import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { FIXTURES_DIR, fixtureFile } from '../src/paths';

export interface InvalidCase {
  readonly why: string;
  readonly payload: unknown;
}

export interface Fixtures {
  readonly valid: readonly unknown[];
  readonly invalid: readonly InvalidCase[];
}

export function loadFixtures(id: string): Fixtures {
  const path = fixtureFile(id);
  if (!existsSync(path)) {
    throw new Error(`Für ${id} fehlen Beispiel-Nutzlasten: ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8')) as Fixtures;
}

export function fixtureIds(): string[] {
  return readdirSync(FIXTURES_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
    .sort();
}
