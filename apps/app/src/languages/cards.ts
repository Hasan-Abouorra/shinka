/**
 * Was eine Karte zeigt (ADR 0024): Vorder- und Rückseite aus den Feldern des Eintrags nach der Vorlage
 * der Sprache. Vorwärts steht das Wort vorn, rückwärts die Bedeutung; eingetippt wird nur rückwärts,
 * also in der gelernten Sprache.
 */
import { frontKeys, type CardDirection, type VocabTemplate } from '@shinka/lenses';
import { withoutGapMarks } from '@shinka/srs';

export interface CardFace {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  /** Felder der gelernten Sprache folgen ihrer Schreibrichtung. */
  readonly script: 'target' | 'base';
}

export interface CardView {
  readonly front: readonly CardFace[];
  readonly back: readonly CardFace[];
  /** Richtige Antworten beim Eintippen; leer bei Karten vorwärts. */
  readonly answers: readonly string[];
}

function faceOf(template: VocabTemplate, fields: ReadonlyMap<string, string>, key: string): CardFace | null {
  const field = template.fields.find((candidate) => candidate.key === key);
  const raw = fields.get(key);
  // Eckige Klammern markieren im Beispielsatz die Lücke für den Lückentext (ADR 0026); die Karte zeigt sie nicht.
  const value = raw === undefined || key !== 'example' ? raw : withoutGapMarks(raw);
  return field === undefined || value === undefined ? null : { key, label: field.label, value, script: field.script };
}

function isFace(face: CardFace | null): face is CardFace {
  return face !== null;
}

export function cardViewOf(template: VocabTemplate, fields: ReadonlyMap<string, string>, direction: CardDirection): CardView {
  const filled = new Set(fields.keys());
  const front = frontKeys(template, direction, filled);
  const back = template[direction].back.filter((key) => !front.includes(key));
  return {
    front: front.map((key) => faceOf(template, fields, key)).filter(isFace),
    back: back.map((key) => faceOf(template, fields, key)).filter(isFace),
    answers: direction === 'reverse' ? template.answers.map((key) => fields.get(key)).filter((value) => value !== undefined) : [],
  };
}

/** Wort und Bedeutung eines Eintrags für den Wortschatz. */
export function entrySummary(template: VocabTemplate, fields: ReadonlyMap<string, string>): { readonly word: string; readonly meaning: string } {
  const first = (keys: readonly string[]) => keys.map((key) => fields.get(key)).find((value) => value !== undefined) ?? '';
  const target = template.fields.filter((field) => field.script === 'target').map((field) => field.key);
  const base = template.fields.filter((field) => field.script === 'base' && field.required).map((field) => field.key);
  return { word: first([...template.answers, ...target]), meaning: first(base) };
}

/** Sucht in allen Feldern und Tags, ohne Groß- und Kleinschreibung. */
export function entryMatches(fields: ReadonlyMap<string, string>, tags: readonly string[], query: string): boolean {
  const wanted = query.trim().toLocaleLowerCase('de');
  if (wanted === '') {
    return true;
  }
  return [...fields.values(), ...tags].some((value) => value.toLocaleLowerCase('de').includes(wanted));
}
