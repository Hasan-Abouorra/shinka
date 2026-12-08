import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Wurzel von `contracts/`, unabhängig davon, von wo ein Skript startet. */
export const CONTRACTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMAS_DIR = join(CONTRACTS_DIR, 'schemas');
export const FIXTURES_DIR = join(CONTRACTS_DIR, 'fixtures');
export const GENERATED_DIR = join(CONTRACTS_DIR, 'generated');

export function schemaFile(id: string): string {
  return join(SCHEMAS_DIR, `${id}.schema.json`);
}

export function fixtureFile(id: string): string {
  return join(FIXTURES_DIR, `${id}.json`);
}
