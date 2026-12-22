/**
 * Vorlagen, mit denen eine neue Sprache beginnt (Konzept, „Einträge und Karten“). Sie sind nur der
 * Anfang: Die Vorlage einer Sprache liegt danach als Daten in `vocab_templates` (E8).
 */
import { templateProblem, type TemplateField, type VocabTemplate } from './vocab';

const WORD: TemplateField = { key: 'word', label: 'Wort', required: true, script: 'target' };
const MEANING: TemplateField = { key: 'meaning', label: 'Bedeutung', required: true, script: 'base' };
const EXAMPLE: TemplateField = { key: 'example', label: 'Beispielsatz', required: false, script: 'target' };

function optional(key: string, label: string, script: TemplateField['script'] = 'target'): TemplateField {
  return { key, label, required: false, script };
}

/** Wort, Bedeutung und Beispielsatz; für jede Sprache ohne eigene Vorlage. */
export const GENERIC_TEMPLATE: VocabTemplate = {
  v: 1,
  fields: [WORD, MEANING, EXAMPLE],
  forward: { front: ['word'], back: ['meaning', 'example'] },
  reverse: { front: ['meaning'], back: ['word', 'example'] },
  answers: ['word'],
};

/** Vorlagen nach der Hauptsprache des Codes, wie im Konzept. */
const BY_LANGUAGE: Readonly<Record<string, VocabTemplate>> = {
  es: {
    v: 1,
    fields: [WORD, MEANING, optional('gender', 'Genus'), optional('conjugation', 'Konjugation'), EXAMPLE],
    forward: { front: ['word'], back: ['meaning', 'gender', 'conjugation', 'example'] },
    reverse: { front: ['meaning'], back: ['word', 'gender', 'conjugation', 'example'] },
    answers: ['word'],
  },
  de: {
    v: 1,
    fields: [WORD, optional('article', 'Artikel'), optional('plural', 'Plural'), MEANING, EXAMPLE],
    forward: { front: ['article', 'word'], back: ['meaning', 'plural', 'example'] },
    reverse: { front: ['meaning'], back: ['article', 'word', 'plural', 'example'] },
    answers: ['word'],
  },
  ar: {
    v: 1,
    fields: [
      { key: 'word', label: 'Wort ohne Vokalzeichen', required: true, script: 'target' },
      optional('vocalized', 'Wort mit Vokalzeichen'),
      optional('root', 'Wurzel'),
      optional('transliteration', 'Umschrift', 'base'),
      MEANING,
      EXAMPLE,
    ],
    forward: { front: ['vocalized'], back: ['word', 'transliteration', 'meaning', 'root', 'example'] },
    reverse: { front: ['meaning'], back: ['vocalized', 'word', 'transliteration', 'root', 'example'] },
    answers: ['word', 'vocalized'],
  },
  en: {
    v: 1,
    fields: [WORD, optional('ipa', 'Aussprache in IPA', 'base'), MEANING, EXAMPLE],
    forward: { front: ['word'], back: ['ipa', 'meaning', 'example'] },
    reverse: { front: ['meaning'], back: ['word', 'ipa', 'example'] },
    answers: ['word'],
  },
  ja: {
    v: 1,
    fields: [WORD, optional('reading', 'Lesung in Kana'), MEANING, EXAMPLE],
    forward: { front: ['word'], back: ['reading', 'meaning', 'example'] },
    reverse: { front: ['meaning'], back: ['word', 'reading', 'example'] },
    answers: ['word', 'reading'],
  },
};

for (const [language, template] of Object.entries({ ...BY_LANGUAGE, generic: GENERIC_TEMPLATE })) {
  const problem = templateProblem(template);
  if (problem !== null) {
    throw new Error(`Vorlage ${language}: ${problem}`);
  }
}

/** Hauptsprache eines Codes nach BCP 47, etwa `es` aus `es-MX`. */
export function primaryLanguageOf(code: string): string {
  return code.split('-')[0]!.toLowerCase();
}

/** Vorlage für eine neue Sprache mit diesem Code. */
export function templateFor(code: string): VocabTemplate {
  return BY_LANGUAGE[primaryLanguageOf(code)] ?? GENERIC_TEMPLATE;
}

/**
 * Felder, die eine Karte vorne zeigt; leere fallen weg. Zeigt die Vorderseite sonst nichts, nimmt sie
 * das erste Pflichtfeld ihrer Richtung, damit keine Karte leer beginnt.
 */
export function frontKeys(template: VocabTemplate, direction: 'forward' | 'reverse', filled: ReadonlySet<string>): string[] {
  const keys = template[direction].front.filter((key) => filled.has(key));
  if (keys.length > 0) {
    return keys;
  }
  const script = direction === 'forward' ? 'target' : 'base';
  const fallback = template.fields.find((field) => field.required && field.script === script);
  return fallback === undefined ? [] : [fallback.key];
}
