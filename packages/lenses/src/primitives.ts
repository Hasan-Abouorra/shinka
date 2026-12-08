/**
 * Bausteine für Schemas, die verlustfrei nach JSON Schema 2020-12 exportierbar
 * sind und in Zod, Ajv und Java gleich urteilen (Anforderung R2, ADR 0006).
 *
 * Warum Muster statt `.min()` und `.max()` bei Texten: Zod zählt UTF-16-Einheiten,
 * JSON Schema zählt Codepoints. Ein Emoji ist in Zod zwei Zeichen lang, in Ajv und
 * Java eines. Ein Muster mit dem Unicode-Flag zählt überall Codepoints.
 *
 * Warum `(?![\s\S])` statt `$`: In Java passt `$` auch vor einem abschließenden
 * Zeilenumbruch, in JavaScript nicht. Der Lookahead bedeutet überall „Textende“.
 */
import { z } from 'zod';
import { STATS } from '@shinka/core';

/** Textende in JavaScript und Java gleichermaßen. */
export const END = '(?![\\s\\S])';

/** UUIDv7 in Kleinbuchstaben, wie `createUuidV7` sie erzeugt. */
export const UUID_V7_PATTERN = `^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}${END}`;

/** Einzeiliger Text mit 1 bis `maxCodePoints` Zeichen. */
export function singleLineText(maxCodePoints: number) {
  return z.string().regex(new RegExp(`^[^\\r\\n]{1,${maxCodePoints}}${END}`, 'u'));
}

/** Mehrzeiliger Text mit 0 bis `maxCodePoints` Zeichen. */
export function multiLineText(maxCodePoints: number) {
  return z.string().regex(new RegExp(`^[\\s\\S]{0,${maxCodePoints}}${END}`, 'u'));
}

export function uuidV7() {
  return z.string().regex(new RegExp(UUID_V7_PATTERN, 'u'));
}

/** HTTPS-Adresse aus druckbaren ASCII-Zeichen; `\s` bedeutet in Java und JavaScript Verschiedenes. */
export function httpsUrl(maxCodePoints: number) {
  return z.string().regex(new RegExp(`^https://[!-~]{1,${maxCodePoints}}${END}`, 'u'));
}

/** Kalendertag JJJJ-MM-TT. Die Gültigkeit des Datums prüft der Domänenkern. */
export function localDay() {
  return z.string().regex(new RegExp(`^[0-9]{4}-[0-9]{2}-[0-9]{2}${END}`, 'u'));
}

export function statId() {
  return z.enum(STATS);
}
