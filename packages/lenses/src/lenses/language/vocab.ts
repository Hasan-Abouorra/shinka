/**
 * Vorlagen und Einträge des Sprachmoduls (E8, ADR 0008 und 0024). Sprachen sind Daten: Eine Vorlage
 * beschreibt die Felder eines Eintrags und was die Karten beider Richtungen zeigen; ein Eintrag hält
 * die Felder eines Wortes. Beides liegt in eigenen Tabellen und wird gegen diese Schemas geprüft.
 *
 * Regeln über mehrere Felder, etwa „jede genannte Feldart gibt es in der Vorlage“, lassen sich nicht
 * verlustfrei in JSON Schema ausdrücken; sie prüfen {@link templateProblem} und {@link entryProblem}.
 */
import { z } from 'zod';
import { definePayloadFamily } from '../../payload';
import { END, singleLineText } from '../../primitives';

/** Schlüssel eines Feldes, etwa `word` oder `reading`. */
export const FIELD_KEY_PATTERN = `^[a-z][a-z0-9_]{0,31}${END}`;

function fieldKey() {
  return z.string().regex(new RegExp(FIELD_KEY_PATTERN, 'u'));
}

/**
 * Ein Feld der Vorlage. `script` sagt, in welcher Sprache es steht: `target` folgt der gelernten Sprache
 * und ihrer Schreibrichtung, `base` der Ausgangssprache, also den Bedeutungen und Erklärungen.
 */
export const templateFieldV1 = z.strictObject({
  key: fieldKey(),
  label: singleLineText(40),
  required: z.boolean(),
  script: z.enum(['target', 'base']),
});

/** Was eine Karte vorne und hinten zeigt, als Liste von Feldschlüsseln. */
export const cardSideV1 = z.strictObject({
  front: z.array(fieldKey()).min(1).max(4),
  back: z.array(fieldKey()).max(12),
});

export const vocabTemplateV1 = z.strictObject({
  v: z.literal(1),
  fields: z.array(templateFieldV1).min(2).max(12),
  /** Vom Wort zur Bedeutung. */
  forward: cardSideV1,
  /** Von der Bedeutung zum Wort. */
  reverse: cardSideV1,
  /** Felder, deren Inhalt beim Eintippen als richtige Antwort gilt, etwa Wort und Lesung. */
  answers: z.array(fieldKey()).min(1).max(4),
});

export const entryFieldV1 = z.strictObject({
  key: fieldKey(),
  /** 1 bis 1000 Zeichen; ein leeres Feld lässt die App weg. */
  value: z.string().regex(new RegExp(`^[\\s\\S]{1,1000}${END}`, 'u')),
});

export const vocabEntryV1 = z.strictObject({
  v: z.literal(1),
  fields: z.array(entryFieldV1).min(1).max(12),
});

export type TemplateField = z.infer<typeof templateFieldV1>;
export type VocabTemplate = z.infer<typeof vocabTemplateV1>;
export type VocabEntry = z.infer<typeof vocabEntryV1>;
export type CardDirection = 'forward' | 'reverse';

export const CARD_DIRECTIONS = ['forward', 'reverse'] as const satisfies readonly CardDirection[];

/** Nutzlasten der Tabellen `vocab_templates` und `vocab_entries`; der Server prüft sie gegen diese Schemas. */
export const vocabPayloads = {
  template: definePayloadFamily<VocabTemplate>('vocab.template', [{ version: 1, schema: vocabTemplateV1 }]),
  entry: definePayloadFamily<VocabEntry>('vocab.entry', [{ version: 1, schema: vocabEntryV1 }]),
} as const;

/** Was an einer Vorlage nicht stimmt, über das Schema hinaus; `null`, wenn sie passt. */
export function templateProblem(template: VocabTemplate): string | null {
  const keys = template.fields.map((field) => field.key);
  if (new Set(keys).size !== keys.length) {
    return 'Jedes Feld braucht einen eigenen Schlüssel.';
  }
  const byKey = new Map(template.fields.map((field) => [field.key, field]));
  const referenced = [
    ...template.forward.front,
    ...template.forward.back,
    ...template.reverse.front,
    ...template.reverse.back,
    ...template.answers,
  ];
  const unknown = referenced.find((key) => !byKey.has(key));
  if (unknown !== undefined) {
    return `Die Karten nennen ein Feld, das es nicht gibt: ${unknown}.`;
  }
  if (template.answers.some((key) => byKey.get(key)?.script !== 'target')) {
    return 'Beim Eintippen gelten nur Felder der gelernten Sprache als Antwort.';
  }
  const required = (script: TemplateField['script']) =>
    template.fields.some((field) => field.required && field.script === script);
  if (!required('target') || !required('base')) {
    return 'Ein Pflichtfeld in der gelernten Sprache und eines für die Bedeutung braucht jede Vorlage.';
  }
  return null;
}

/** Tags aus einer Eingabe wie „Essen, Verben“: einzeln getrimmt, ohne doppelte, höchstens zehn zu je 40 Zeichen. */
export function tagsOf(text: string): string[] {
  const tags: string[] = [];
  for (const part of text.split(/[,;]/u)) {
    const tag = Array.from(part.trim().replace(/\s+/gu, ' ')).slice(0, 40).join('');
    if (tag !== '' && !tags.some((known) => known.toLocaleLowerCase('de') === tag.toLocaleLowerCase('de'))) {
      tags.push(tag);
    }
  }
  return tags.slice(0, 10);
}

/** Wert eines Feldes oder `null`. */
export function fieldValue(entry: VocabEntry, key: string): string | null {
  return entry.fields.find((field) => field.key === key)?.value ?? null;
}

/**
 * Was an einem Eintrag nicht zur Vorlage passt; `null`, wenn er passt. Leere Felder lässt die App weg,
 * statt sie zu speichern.
 */
export function entryProblem(entry: VocabEntry, template: VocabTemplate): string | null {
  const keys = entry.fields.map((field) => field.key);
  if (new Set(keys).size !== keys.length) {
    return 'Ein Feld steht doppelt im Eintrag.';
  }
  const byKey = new Map(template.fields.map((field) => [field.key, field]));
  const unknown = keys.find((key) => !byKey.has(key));
  if (unknown !== undefined) {
    return `Die Vorlage kennt das Feld ${unknown} nicht.`;
  }
  if (entry.fields.some((field) => field.value.trim() === '')) {
    return 'Leere Felder gehören nicht in den Eintrag.';
  }
  const missing = template.fields.find((field) => field.required && !keys.includes(field.key));
  return missing === undefined ? null : `${missing.label} fehlt.`;
}
