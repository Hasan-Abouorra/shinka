#!/usr/bin/env node
/**
 * Zeigt nach einem gescheiterten CI-Lauf das Ende jedes Protokolls als Hinweis (Annotation) an.
 * Hinweise lassen sich über die GitHub-API lesen, auch wenn die Protokolle selbst nicht erreichbar sind.
 * Aufruf: node e2e/report-failure.mjs <datei oder verzeichnis> ...
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const TAIL_CHARS = 3500;
const escapeData = (text) => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
const escapeProperty = (text) => escapeData(text).replaceAll(':', '%3A').replaceAll(',', '%2C');

const files = process.argv.slice(2).flatMap((path) => {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).map((name) => join(path, name)).filter((file) => statSync(file).isFile());
});

for (const file of files) {
  const text = readFileSync(file, 'utf8').trim();
  if (text === '') continue;
  const tail = text.length > TAIL_CHARS ? `…${text.slice(-TAIL_CHARS)}` : text;
  console.log(`::error title=${escapeProperty(basename(file))}::${escapeData(tail)}`);
}
