/**
 * Einstellungen einer Sprache (Konzept, „Eine Sprache anlegen“; ADR 0024). Jede Sprache ist eine
 * Zeile in `languages`; diese Funktionen prüfen das Formular und schlagen Werte vor.
 */
import { END } from '../../primitives';

/** Sprachcode nach BCP 47 in der Form, die die Datenbank prüft, etwa `es`, `en-GB` oder `zh-Hant`. */
export const LANGUAGE_CODE_PATTERN = `^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}${END}`;

export const LANGUAGE_DEFAULTS = {
  newCardsPerDay: 10,
  /** Ziel-Behaltensquote in Prozent; FSRS plant die Abstände danach (ADR 0008). */
  desiredRetention: 90,
  baseLanguage: 'de',
  ignoreMarks: true,
} as const;

export const NEW_CARDS_PER_DAY = { min: 0, max: 200 } as const;
export const DESIRED_RETENTION = { min: 70, max: 97 } as const;
export const BASE_LANGUAGES = ['de', 'en'] as const;
export type BaseLanguage = (typeof BASE_LANGUAGES)[number];

/** Sprachen, die von rechts nach links geschrieben werden, nach ihrer Hauptsprache. */
const RIGHT_TO_LEFT = new Set(['ar', 'he', 'fa', 'ur', 'yi', 'ps', 'dv', 'sd', 'ug', 'ckb', 'syr']);

/** Schrift, die von rechts nach links läuft, auch wenn die Hauptsprache sonst anders geschrieben wird. */
const RIGHT_TO_LEFT_SCRIPTS = new Set(['arab', 'hebr', 'thaa', 'syrc', 'nkoo', 'adlm']);

/** Schreibrichtung aus dem Code; eine Schrift im Code geht der Sprache vor, etwa `az-Arab`. */
export function directionOf(code: string): 'ltr' | 'rtl' {
  const parts = code.toLowerCase().split('-');
  const script = parts.slice(1).find((part) => part.length === 4);
  if (script !== undefined) {
    return RIGHT_TO_LEFT_SCRIPTS.has(script) ? 'rtl' : 'ltr';
  }
  return RIGHT_TO_LEFT.has(parts[0]!) ? 'rtl' : 'ltr';
}

/** Deutsche Namen und ihr Code; dient nur dem Vorausfüllen, Sprachen bleiben Daten (E8). */
const CODES: Readonly<Record<string, string>> = {
  Spanisch: 'es',
  Englisch: 'en',
  Arabisch: 'ar',
  Französisch: 'fr',
  Italienisch: 'it',
  Japanisch: 'ja',
  Chinesisch: 'zh',
  Koreanisch: 'ko',
  Türkisch: 'tr',
  Portugiesisch: 'pt',
  Russisch: 'ru',
  Niederländisch: 'nl',
  Polnisch: 'pl',
  Schwedisch: 'sv',
  Norwegisch: 'no',
  Griechisch: 'el',
  Hebräisch: 'he',
  Persisch: 'fa',
  Ukrainisch: 'uk',
  Latein: 'la',
  Deutsch: 'de',
  Hindi: 'hi',
};

/** Code zu einem Sprachnamen, wie die Schnellerfassung ihn erkennt; `null`, wenn er unbekannt ist. */
export function codeForName(name: string): string | null {
  const wanted = name.trim().toLocaleLowerCase('de');
  const found = Object.entries(CODES).find(([known]) => known.toLocaleLowerCase('de') === wanted);
  return found === undefined ? null : found[1];
}

export interface LanguageForm {
  readonly name: string;
  readonly code: string;
  readonly baseLanguage: string;
  readonly newCardsPerDay: string;
  readonly desiredRetention: string;
  readonly ignoreMarks: boolean;
}

export interface LanguageSettings {
  readonly name: string;
  readonly code: string;
  readonly baseLanguage: BaseLanguage;
  readonly newCardsPerDay: number;
  readonly desiredRetention: number;
  readonly ignoreMarks: boolean;
}

export type LanguageFormResult =
  | { readonly ok: true; readonly settings: LanguageSettings }
  | { readonly ok: false; readonly field: keyof LanguageForm; readonly message: string };

function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : null;
}

/** Prüft das Formular „Sprache anlegen“; die Meldungen sagen, was zu ändern ist. */
export function parseLanguageForm(form: LanguageForm): LanguageFormResult {
  const name = Array.from(form.name.trim().replace(/\s+/gu, ' ')).slice(0, 60).join('');
  if (name === '') {
    return { ok: false, field: 'name', message: 'Gib der Sprache einen Namen, etwa „Spanisch“.' };
  }
  const code = form.code.trim();
  if (!new RegExp(LANGUAGE_CODE_PATTERN, 'u').test(code) || code.length > 35) {
    return { ok: false, field: 'code', message: 'Code nach BCP 47, etwa „es“, „en-GB“ oder „ar“.' };
  }
  if (!(BASE_LANGUAGES as readonly string[]).includes(form.baseLanguage)) {
    return { ok: false, field: 'baseLanguage', message: 'Ausgangssprache ist Deutsch oder Englisch.' };
  }
  const perDay = wholeNumber(form.newCardsPerDay);
  if (perDay === null || perDay < NEW_CARDS_PER_DAY.min || perDay > NEW_CARDS_PER_DAY.max) {
    return { ok: false, field: 'newCardsPerDay', message: 'Neue Karten pro Tag: eine ganze Zahl von 0 bis 200.' };
  }
  const retention = wholeNumber(form.desiredRetention);
  if (retention === null || retention < DESIRED_RETENTION.min || retention > DESIRED_RETENTION.max) {
    return { ok: false, field: 'desiredRetention', message: 'Ziel-Behaltensquote: eine ganze Zahl von 70 bis 97 Prozent.' };
  }
  return {
    ok: true,
    settings: {
      name,
      code,
      baseLanguage: form.baseLanguage as BaseLanguage,
      newCardsPerDay: perDay,
      desiredRetention: retention,
      ignoreMarks: form.ignoreMarks,
    },
  };
}

/** Vorausgefülltes Formular, etwa aus der Schnellerfassung: „Spanisch 20 neue Karten“. */
export function languageFormFor(name: string | null, cardsPerDay: number | null): LanguageForm {
  const code = name === null ? null : codeForName(name);
  const perDay =
    cardsPerDay !== null && cardsPerDay >= NEW_CARDS_PER_DAY.min && cardsPerDay <= NEW_CARDS_PER_DAY.max
      ? cardsPerDay
      : LANGUAGE_DEFAULTS.newCardsPerDay;
  return {
    name: name ?? '',
    code: code ?? '',
    baseLanguage: LANGUAGE_DEFAULTS.baseLanguage,
    newCardsPerDay: String(perDay),
    desiredRetention: String(LANGUAGE_DEFAULTS.desiredRetention),
    ignoreMarks: LANGUAGE_DEFAULTS.ignoreMarks,
  };
}
