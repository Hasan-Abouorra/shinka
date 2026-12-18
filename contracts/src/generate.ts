/**
 * Erzeugt die Verträge aus den Quellen im Code:
 * - `schemas/<id>.schema.json` aus den Zod-Schemas in `@shinka/lenses`,
 * - `generated/sync-policies.properties`, `generated/sync-protocol.properties` und
 *   `generated/field-groups.properties` aus den Konfliktregeln, dem Upload-Protokoll
 *   und den Feldgruppen in `@shinka/core`,
 * - `generated/stamp-examples.properties` mit Grenzfällen der Stempel-Reihenfolge,
 * - `generated/dedup-keys.properties` aus den Vorlagen der fachlichen Schlüssel,
 * - `generated/openapi.json` aus `openapi/shinka-api.yaml`, damit die Spring-Tests den Vertrag ohne
 *   YAML-Bibliothek lesen.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  dedupKeyTemplatesAsProperties,
  fieldGroupsAsProperties,
  stampExamplesAsProperties,
  syncPoliciesAsProperties,
  syncProtocolAsProperties,
} from '@shinka/core';
import { exportableSchemas } from '@shinka/lenses';
import { parse } from 'yaml';
import { toContractSchema } from './contract-schema';
import { CONTRACTS_DIR, GENERATED_DIR, SCHEMAS_DIR, schemaFile } from './paths';

export interface GeneratedFile {
  readonly path: string;
  readonly content: string;
}

export function generateContractFiles(): GeneratedFile[] {
  const schemas = exportableSchemas().map((entry) => ({
    path: schemaFile(entry.id),
    content: `${JSON.stringify(toContractSchema(entry), null, 2)}\n`,
  }));
  return [
    ...schemas,
    { path: join(GENERATED_DIR, 'sync-policies.properties'), content: syncPoliciesAsProperties() },
    { path: join(GENERATED_DIR, 'sync-protocol.properties'), content: syncProtocolAsProperties() },
    { path: join(GENERATED_DIR, 'field-groups.properties'), content: fieldGroupsAsProperties() },
    { path: join(GENERATED_DIR, 'stamp-examples.properties'), content: stampExamplesAsProperties() },
    { path: join(GENERATED_DIR, 'dedup-keys.properties'), content: dedupKeyTemplatesAsProperties() },
    { path: join(GENERATED_DIR, 'openapi.json'), content: openApiAsJson() },
  ];
}

function openApiAsJson(): string {
  const source = readFileSync(join(CONTRACTS_DIR, 'openapi', 'shinka-api.yaml'), 'utf8');
  return `${JSON.stringify(parse(source), null, 2)}\n`;
}

/** Abweichungen zwischen erzeugten und vorhandenen Dateien, einschließlich verwaister Schemas. */
export function findDrift(files: readonly GeneratedFile[] = generateContractFiles()): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (!existsSync(file.path)) {
      problems.push(`fehlt: ${file.path}`);
    } else if (readFileSync(file.path, 'utf8') !== file.content) {
      problems.push(`veraltet: ${file.path}`);
    }
  }
  const expected = new Set(files.map((file) => file.path));
  if (existsSync(SCHEMAS_DIR)) {
    for (const name of readdirSync(SCHEMAS_DIR)) {
      const path = join(SCHEMAS_DIR, name);
      if (name.endsWith('.schema.json') && !expected.has(path)) {
        problems.push(`verwaist: ${path}`);
      }
    }
  }
  return problems;
}
