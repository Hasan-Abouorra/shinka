/**
 * Einträge aus einer CSV-Datei (Konzept, „Einträge und Karten“; ADR 0026). Gelesen wird das Format des
 * Exports (ADR 0024, Punkt 15): Spalten nach Feldschlüssel oder Beschriftung der Vorlage, dazu Sprache,
 * Code und Tags. Ohne Kopfzeile gelten die ersten beiden Spalten als Wort und Bedeutung. Wörter, die
 * es in der Sprache schon gibt, bleiben unverändert (Hasans Entscheidung).
 */
import { primaryLanguageOf } from './templates';
import { entryProblem, tagsOf, type VocabEntry, type VocabTemplate } from './vocab';

/** Höchstens so viele Einträge auf einmal; mehr Zeilen werden nicht gelesen. */
export const MAX_IMPORT_ROWS = 2000;
/** Längster Inhalt eines Feldes, wie im Schema der Einträge. */
const MAX_FIELD_LENGTH = 1000;

/**
 * Zerlegt CSV nach RFC 4180: Anführungszeichen, verdoppelte Anführungszeichen, Zeilenumbrüche in
 * Feldern, CRLF oder LF, ein Byte Order Mark am Anfang. Das Trennzeichen erkennt die erste Zeile:
 * Komma, Semikolon oder Tabulator. Liefert Zeilen mit ihrer Nummer in der Datei.
 */
export function parseCsv(text: string): { readonly line: number; readonly cells: string[] }[] {
  const source = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const delimiter = delimiterOf(source);
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        if (char === '\n') {
          line += 1;
        }
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') {
        index += 1;
      }
      cells.push(cell);
      rows.push({ line: rowLine, cells });
      cells = [];
      cell = '';
      line += 1;
      rowLine = line;
    } else {
      cell += char;
    }
  }
  if (cell !== '' || cells.length > 0) {
    cells.push(cell);
    rows.push({ line: rowLine, cells });
  }
  return rows.filter((row) => row.cells.some((value) => value.trim() !== ''));
}

function delimiterOf(text: string): string {
  const first = text.split(/\r?\n/u, 1)[0] ?? '';
  const outside = first.replace(/"[^"]*"/gu, '');
  const counts = [',', ';', '\t'].map((candidate) => ({
    candidate,
    count: outside.split(candidate).length - 1,
  }));
  const best = counts.reduce((winner, next) => (next.count > winner.count ? next : winner));
  return best.count === 0 ? ',' : best.candidate;
}

export interface ImportedEntry {
  /** Zeile in der Datei, für Meldungen. */
  readonly line: number;
  readonly entry: VocabEntry;
  readonly tags: string[];
}

export interface ImportProblem {
  readonly line: number;
  readonly message: string;
}

export interface VocabularyImport {
  /** Neue Einträge, in der Reihenfolge der Datei. */
  readonly entries: ImportedEntry[];
  /** Wörter, die es in der Sprache oder weiter oben in der Datei schon gibt. */
  readonly duplicates: number;
  /** Zeilen mit dem Code einer anderen Sprache. */
  readonly otherLanguage: number;
  readonly problems: ImportProblem[];
}

/** Schlüssel, unter dem zwei Einträge dasselbe Wort sind: das erste Antwortfeld, ohne Unterschiede in Groß- und Kleinschreibung. */
export function entryWordKey(entry: VocabEntry, template: VocabTemplate, locale: string): string | null {
  for (const key of template.answers) {
    const value = entry.fields.find((field) => field.key === key)?.value;
    if (value !== undefined && value.trim() !== '') {
      return `${key}:${value.normalize('NFC').replace(/\s+/gu, ' ').trim().toLocaleLowerCase(locale)}`;
    }
  }
  return null;
}

const LANGUAGE_COLUMNS = new Set(['language', 'sprache']);
const CODE_COLUMNS = new Set(['code']);
const TAG_COLUMNS = new Set(['tags', 'tag']);

type Column = { readonly kind: 'field'; readonly key: string } | { readonly kind: 'code' } | { readonly kind: 'tags' } | { readonly kind: 'ignore' };

function headerOf(cells: readonly string[], template: VocabTemplate): Column[] | null {
  const byName = new Map<string, string>();
  for (const field of template.fields) {
    byName.set(field.key.toLowerCase(), field.key);
    byName.set(field.label.toLocaleLowerCase('de'), field.key);
  }
  const columns = cells.map((cell): Column => {
    const name = cell.trim().toLocaleLowerCase('de');
    const key = byName.get(name);
    if (key !== undefined) {
      return { kind: 'field', key };
    }
    if (CODE_COLUMNS.has(name)) {
      return { kind: 'code' };
    }
    if (TAG_COLUMNS.has(name)) {
      return { kind: 'tags' };
    }
    return { kind: 'ignore' };
  });
  const known = cells.some((cell) => {
    const name = cell.trim().toLocaleLowerCase('de');
    return byName.has(name) || LANGUAGE_COLUMNS.has(name) || CODE_COLUMNS.has(name) || TAG_COLUMNS.has(name);
  });
  return known ? columns : null;
}

/** Ohne Kopfzeile: Wort und Bedeutung, also das erste Pflichtfeld jeder Seite. */
function defaultColumns(template: VocabTemplate): Column[] {
  const word = template.fields.find((field) => field.required && field.script === 'target')!;
  const meaning = template.fields.find((field) => field.required && field.script === 'base')!;
  return [
    { kind: 'field', key: word.key },
    { kind: 'field', key: meaning.key },
  ];
}

/**
 * Liest Einträge für eine Sprache aus CSV. `existing` sind die Einträge, die die Sprache schon hat; ein
 * Wort daraus wird übersprungen, ebenso ein Wort, das weiter oben in der Datei steht.
 */
export function vocabularyFromCsv(text: string, template: VocabTemplate, languageCode: string, existing: readonly VocabEntry[]): VocabularyImport {
  const rows = parseCsv(text);
  const problems: ImportProblem[] = [];
  const entries: ImportedEntry[] = [];
  let duplicates = 0;
  let otherLanguage = 0;
  if (rows.length === 0) {
    return {
      entries,
      duplicates,
      otherLanguage,
      problems: [{ line: 1, message: 'Die Datei enthält keine Zeilen.' }],
    };
  }
  const header = headerOf(rows[0]!.cells, template);
  const columns = header ?? defaultColumns(template);
  const data = header === null ? rows : rows.slice(1);
  const ignored =
    header === null
      ? []
      : rows[0]!.cells.filter((cell, index) => columns[index]!.kind === 'ignore' && !LANGUAGE_COLUMNS.has(cell.trim().toLocaleLowerCase('de')) && cell.trim() !== '');
  if (ignored.length > 0) {
    problems.push({
      line: rows[0]!.line,
      message: `Diese Spalten kennt die Vorlage nicht; sie bleiben leer: ${ignored.join(', ')}.`,
    });
  }
  if (data.length > MAX_IMPORT_ROWS) {
    problems.push({
      line: data[MAX_IMPORT_ROWS]!.line,
      message: `Mehr als ${MAX_IMPORT_ROWS.toLocaleString('de-DE')} Einträge: Ab hier liest der Import nicht weiter.`,
    });
  }
  const seen = new Set(existing.map((entry) => entryWordKey(entry, template, languageCode)).filter((key): key is string => key !== null));
  const wanted = primaryLanguageOf(languageCode).toLowerCase();

  for (const row of data.slice(0, MAX_IMPORT_ROWS)) {
    const fields: { key: string; value: string }[] = [];
    let tags: string[] = [];
    let code: string | null = null;
    let tooLong: string | null = null;
    for (const [index, raw] of row.cells.entries()) {
      const column = columns[index];
      const value = raw.trim();
      if (column === undefined || value === '') {
        continue;
      }
      if (column.kind === 'field') {
        if (Array.from(value).length > MAX_FIELD_LENGTH) {
          tooLong = template.fields.find((field) => field.key === column.key)?.label ?? column.key;
        } else if (!fields.some((field) => field.key === column.key)) {
          fields.push({ key: column.key, value });
        }
      } else if (column.kind === 'tags') {
        tags = tagsOf(value);
      } else if (column.kind === 'code') {
        code = value;
      }
    }
    if (code !== null && primaryLanguageOf(code).toLowerCase() !== wanted) {
      otherLanguage += 1;
      continue;
    }
    if (tooLong !== null) {
      problems.push({
        line: row.line,
        message: `${tooLong} ist länger als ${MAX_FIELD_LENGTH.toLocaleString('de-DE')} Zeichen.`,
      });
      continue;
    }
    // In der Reihenfolge der Vorlage, wie das Formular sie speichert.
    const order = template.fields.map((field) => field.key);
    const entry: VocabEntry = {
      v: 1,
      fields: fields.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)),
    };
    const problem = fields.length === 0 ? 'Die Zeile hat keine Felder der Vorlage.' : entryProblem(entry, template);
    if (problem !== null) {
      problems.push({ line: row.line, message: problem });
      continue;
    }
    const key = entryWordKey(entry, template, languageCode);
    if (key !== null && seen.has(key)) {
      duplicates += 1;
      continue;
    }
    if (key !== null) {
      seen.add(key);
    }
    entries.push({ line: row.line, entry, tags });
  }
  return { entries, duplicates, otherLanguage, problems };
}
