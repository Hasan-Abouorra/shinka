/** Hilfen für die Schnellerfassung: Normalisieren, Wortgrenzen und Aufräumen des Titels. */

/** Wortgrenzen für Unicode-Text; `\b` kennt in JavaScript keine Umlaute. */
export const WORD_START = '(?<![\\p{L}\\p{N}])';
export const WORD_END = '(?![\\p{L}\\p{N}])';

export function normalize(input: string): string {
  return input.normalize('NFC').toLowerCase();
}

/** Wörter aus Buchstaben und Ziffern, kleingeschrieben. */
export function words(text: string): string[] {
  return normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface Span {
  readonly start: number;
  readonly end: number;
}

/** Alle Treffer eines Musters samt Position; das Muster darf kein g-Flag tragen. */
export function matchesOf(pattern: RegExp, text: string): RegExpExecArray[] {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return [...text.matchAll(new RegExp(pattern.source, flags))];
}

export function spanOf(match: RegExpExecArray): Span {
  return { start: match.index, end: match.index + match[0].length };
}

export function overlaps(span: Span, taken: readonly Span[]): boolean {
  return taken.some((other) => span.start < other.end && other.start < span.end);
}

/** Entfernt Textstellen und räumt Leerraum und Satzzeichen an den Rändern auf. */
export function removeSpans(input: string, spans: readonly Span[]): string {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let result = '';
  let cursor = 0;
  for (const span of sorted) {
    if (span.start >= cursor) {
      result += `${input.slice(cursor, span.start)} `;
    }
    cursor = Math.max(cursor, span.end);
  }
  result += input.slice(cursor);
  return tidy(result);
}

export function tidy(text: string): string {
  return text
    .replace(/\s+/gu, ' ')
    .replace(/\s+([,.;:!?])/gu, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/gu, '$1')
    .replace(/^[\s,.;:–—-]+/u, '')
    .replace(/[\s,;:–—-]+$/u, '')
    .trim();
}

/** Zahl aus Ziffern mit Komma oder Punkt als Dezimaltrenner. */
export function parseNumber(text: string): number {
  return Number(text.replace(',', '.'));
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  ein: 1,
  eine: 1,
  einen: 1,
  einem: 1,
  einer: 1,
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwölf: 12,
  one: 1,
  a: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

export const NUMBER_WORD_PATTERN = Object.keys(NUMBER_WORDS).join('|');

/** Liest „3“, „drei“ oder „einer“ als Zahl. */
export function countOf(text: string): number | null {
  const value = /^\d+$/u.test(text) ? Number(text) : NUMBER_WORDS[normalize(text)];
  return value === undefined ? null : value;
}
