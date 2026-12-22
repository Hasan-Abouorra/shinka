/**
 * Eintippen (Konzept, „Übungsformen“ und „Schriften und Schreibrichtung“): Die App vergleicht
 * normalisierten Unicode-Text. Auf Wunsch ignoriert sie Akzente und Vokalzeichen und vereinheitlicht
 * Alef-Formen. Richtig zählt als Gut, ein Tippfehler als Schwer, falsch als Nochmal (ADR 0008).
 */
export interface AnswerOptions {
  /** Sprachcode der gelernten Sprache, für Groß- und Kleinschreibung, etwa im Türkischen. */
  readonly locale: string;
  /** Akzente, arabische und hebräische Vokalzeichen ignorieren. */
  readonly ignoreMarks: boolean;
}

export type AnswerResult = 'correct' | 'typo' | 'wrong';

/**
 * Zeichen, die „Akzente und Vokalzeichen“ sind: lateinische, griechische und kyrillische Akzente,
 * arabische Harakat samt Koranzeichen und hebräische Punkte. Japanische Stimmhaftigkeitszeichen
 * (U+3099, U+309A) gehören nicht dazu; か und が sind verschiedene Silben.
 */
const MARKS = /[\u0300-\u036f\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/gu;
const ALEF_FORMS = /[\u0622\u0623\u0625\u0671]/gu;
const TATWEEL = /\u0640/gu;
const EDGE_PUNCTUATION = /^[\s.,;:!?¡¿"'«»„“”‚‘’()[\]-]+|[\s.,;:!?¡¿"'«»„“”‚‘’()[\]-]+$/gu;

export function normalizeAnswer(text: string, options: AnswerOptions): string {
  let result = text.normalize('NFC').replace(/\s+/gu, ' ').trim();
  result = result.toLocaleLowerCase(options.locale);
  result = result.replace(EDGE_PUNCTUATION, '');
  if (options.ignoreMarks) {
    result = result.normalize('NFD').replace(MARKS, '').replace(ALEF_FORMS, '\u0627').replace(TATWEEL, '').normalize('NFC');
  }
  return result;
}

/** Varianten einer erwarteten Antwort: durch Komma, Semikolon, Schrägstrich oder senkrechten Strich getrennt, mit und ohne Klammerteil. */
export function answerVariants(expected: string): string[] {
  const variants = new Set<string>();
  for (const part of expected.split(/[,;/|]/u)) {
    const trimmed = part.trim();
    if (trimmed === '') {
      continue;
    }
    variants.add(trimmed);
    const withoutBrackets = trimmed.replace(/\([^)]*\)/gu, ' ').replace(/\s+/gu, ' ').trim();
    if (withoutBrackets !== '') {
      variants.add(withoutBrackets);
    }
  }
  return [...variants];
}

/** Abstand nach Damerau-Levenshtein (benachbarte Vertauschung zählt einfach), über Codepoints. */
export function editDistance(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  const rows = x.length + 1;
  const columns = y.length + 1;
  const table: number[][] = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => (row === 0 ? column : column === 0 ? row : 0)),
  );
  for (let row = 1; row < rows; row++) {
    for (let column = 1; column < columns; column++) {
      const cost = x[row - 1] === y[column - 1] ? 0 : 1;
      let best = Math.min(table[row - 1]![column]! + 1, table[row]![column - 1]! + 1, table[row - 1]![column - 1]! + cost);
      if (row > 1 && column > 1 && x[row - 1] === y[column - 2] && x[row - 2] === y[column - 1]) {
        best = Math.min(best, table[row - 2]![column - 2]! + 1);
      }
      table[row]![column] = best;
    }
  }
  return table[rows - 1]![columns - 1]!;
}

/** Wie viele Fehler noch als Tippfehler gelten: keiner bis zwei Zeichen, einer bis acht, sonst zwei. */
export function typoAllowance(length: number): number {
  return length <= 2 ? 0 : length <= 8 ? 1 : 2;
}

/** Bewertet eine eingetippte Antwort gegen alle erwarteten Felder, etwa Wort und Lesung. */
export function checkTypedAnswer(typed: string, expected: readonly string[], options: AnswerOptions): AnswerResult {
  const answer = normalizeAnswer(typed, options);
  if (answer === '') {
    return 'wrong';
  }
  let result: AnswerResult = 'wrong';
  for (const value of expected) {
    for (const variant of answerVariants(value)) {
      const target = normalizeAnswer(variant, options);
      if (target === '') {
        continue;
      }
      if (answer === target) {
        return 'correct';
      }
      const distance = editDistance(answer, target);
      if (distance <= typoAllowance(Array.from(target).length)) {
        result = 'typo';
      }
    }
  }
  return result;
}
