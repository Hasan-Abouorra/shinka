/**
 * Übungsformen der Sprach-Lens (Konzept, „Übungsformen“; ADR 0026): Was die gewählte Form mit der
 * aktuellen Karte macht. Rein und ohne React, damit Tests es ohne Bildschirm prüfen. Passt eine Form
 * nicht zur Karte, kommt sie als Karteikarte (Hasans Entscheidung).
 */
import type { VocabTemplate } from '@shinka/lenses';
import { choiceOptions, clozeOf, matchingRound, type Cloze, type MatchCard } from '@shinka/srs';
import { cardViewOf, entrySummary } from './cards';
import type { Entry } from './data';

export type ExerciseMode = 'flashcard' | 'typing' | 'cloze' | 'listening' | 'choice' | 'matching';

/** Die Leiste oben in der Lens. „Eintippen“ behält die Kennung aus Teil 1, auf die Tests sich stützen. */
export const EXERCISE_MODES: readonly {
  readonly mode: ExerciseMode;
  readonly label: string;
  readonly testID: string;
}[] = [
  {
    mode: 'flashcard',
    label: 'Karteikarte',
    testID: 'language-mode-flashcard',
  },
  { mode: 'typing', label: 'Eintippen', testID: 'language-typing' },
  { mode: 'cloze', label: 'Lückentext', testID: 'language-mode-cloze' },
  { mode: 'listening', label: 'Hören', testID: 'language-mode-listening' },
  { mode: 'choice', label: 'Multiple Choice', testID: 'language-mode-choice' },
  { mode: 'matching', label: 'Zuordnen', testID: 'language-mode-matching' },
];

/** Feld des Beispielsatzes in den Vorlagen; aus ihm entsteht der Lückentext. */
export const EXAMPLE_KEY = 'example';

export type Presentation =
  | { readonly kind: 'flashcard' }
  | { readonly kind: 'typing'; readonly answers: readonly string[] }
  | { readonly kind: 'cloze'; readonly cloze: Cloze; readonly hint: string }
  | {
      readonly kind: 'listening';
      readonly answers: readonly string[];
      readonly spoken: string;
    }
  | {
      readonly kind: 'choice';
      readonly prompt: string;
      readonly options: readonly string[];
      readonly correct: string;
    };

const FLASHCARD: Presentation = { kind: 'flashcard' };

function answersOf(template: VocabTemplate, entry: Entry): string[] {
  return template.answers.map((key) => entry.fields.get(key)).filter((value): value is string => value !== undefined && value.trim() !== '');
}

/**
 * Wie die Karte in der gewählten Form kommt:
 * - Eintippen und Lückentext gelten für Karten von der Bedeutung zum Wort, also in der gelernten Sprache;
 *   der Lückentext braucht einen Beispielsatz mit Lücke.
 * - Hören gilt für Karten vom Wort zur Bedeutung: Die Systemstimme liest, was vorne stünde.
 * - Multiple Choice gilt nur für Karten, die schon gelernt sind, und braucht drei andere Antworten.
 * - Zuordnen zeigt eine eigene Runde; die einzelne Karte kommt dann als Karteikarte.
 */
export function presentationOf(input: {
  readonly mode: ExerciseMode;
  readonly direction: 'forward' | 'reverse';
  readonly template: VocabTemplate;
  readonly entry: Entry;
  /** Ob die Karte schon gelernt ist, also nicht mehr neu. */
  readonly learned: boolean;
  /** Alle Einträge der Sprache; aus den anderen kommen die falschen Antworten. */
  readonly entries: readonly Entry[];
  readonly languageCode: string;
  /** Mischt Antworten gleich, solange Karte und Tag gleich sind, etwa `Karte|Tag`. */
  readonly seed: string;
}): Presentation {
  const { mode, direction, template, entry } = input;
  switch (mode) {
    case 'typing': {
      const answers = cardViewOf(template, entry.fields, direction).answers;
      return answers.length > 0 ? { kind: 'typing', answers } : FLASHCARD;
    }
    case 'cloze': {
      const example = entry.fields.get(EXAMPLE_KEY);
      if (direction !== 'reverse' || example === undefined) {
        return FLASHCARD;
      }
      const cloze = clozeOf(example, answersOf(template, entry), input.languageCode);
      return cloze === null
        ? FLASHCARD
        : {
            kind: 'cloze',
            cloze,
            hint: entrySummary(template, entry.fields).meaning,
          };
    }
    case 'listening': {
      if (direction !== 'forward') {
        return FLASHCARD;
      }
      const spoken = cardViewOf(template, entry.fields, 'forward')
        .front.filter((face) => face.script === 'target')
        .map((face) => face.value)
        .join(' ')
        .trim();
      const answers = answersOf(template, entry);
      // Was die Stimme liest, etwa „der Hund“, gilt auch als Antwort, neben dem Wort allein.
      return spoken === '' || answers.length === 0
        ? FLASHCARD
        : {
            kind: 'listening',
            answers: [...new Set([...answers, spoken])],
            spoken,
          };
    }
    case 'choice': {
      if (!input.learned) {
        return FLASHCARD;
      }
      const own = entrySummary(template, entry.fields);
      const others = input.entries.filter((other) => other.id !== entry.id).map((other) => entrySummary(template, other.fields));
      const forward = direction === 'forward';
      const correct = forward ? own.meaning : own.word;
      const options = choiceOptions(
        correct,
        others.map((other) => (forward ? other.meaning : other.word)),
        input.seed,
      );
      return options === null || correct === ''
        ? FLASHCARD
        : {
            kind: 'choice',
            prompt: forward ? own.word : own.meaning,
            options,
            correct,
          };
    }
    case 'flashcard':
    case 'matching':
      return FLASHCARD;
  }
}

/**
 * Eine Runde Zuordnen aus dem Plan des Tages: Karten, die schon gelernt sind, in der Reihenfolge des
 * Plans, ohne zurückgestellte. `null`, wenn es keine zwei Paare gibt; dann kommen die Karten einzeln.
 */
export function matchingRoundOf(input: {
  readonly queue: readonly string[];
  readonly learned: (cardId: string) => boolean;
  readonly cards: ReadonlyMap<string, { readonly id: string; readonly entry_id: string }>;
  readonly entries: ReadonlyMap<string, Entry>;
  readonly template: VocabTemplate;
  readonly seed: string;
}): { readonly words: MatchCard[]; readonly meanings: MatchCard[] } | null {
  const candidates: MatchCard[] = [];
  for (const cardId of input.queue) {
    const card = input.cards.get(cardId);
    const entry = card === undefined ? undefined : input.entries.get(card.entry_id);
    if (card === undefined || entry === undefined || !input.learned(cardId)) {
      continue;
    }
    const summary = entrySummary(input.template, entry.fields);
    candidates.push({
      cardId,
      entryId: entry.id,
      word: summary.word,
      meaning: summary.meaning,
    });
  }
  return matchingRound(candidates, input.seed);
}

/**
 * XP-Zeile der Lens: 2 LNG je Bewertung, 1 LNG je wiedererkannter Karte (ADR 0024 und 0026). Bei der
 * Intensität „Aus“ ohne XP (ADR 0030).
 */
/**
 * Combo-Zähler bei „Voll“ (ADR 0034, Punkt 6): Eine richtige Antwort zählt hoch, eine falsche setzt auf null.
 * Richtig sind die Bewertungen ab „Schwer“, eine richtige Wahl und ein richtiges Paar.
 */
export function comboAfter(combo: number, correct: boolean): number {
  return correct ? combo + 1 : 0;
}

/** Ab zwei richtigen Antworten in Folge sichtbar. */
export function comboLabel(combo: number): string | null {
  return combo >= 2 ? `Combo ×${combo}` : null;
}

export function xpLine(reviewed: number, recognized: number, showsXp = true): string {
  const parts: string[] = [];
  if (reviewed > 0) {
    parts.push(`${reviewed} ${reviewed === 1 ? 'Bewertung' : 'Bewertungen'} heute`);
  }
  if (recognized > 0) {
    parts.push(reviewed > 0 ? `${recognized} wiedererkannt` : `${recognized} wiedererkannt heute`);
  }
  if (showsXp) {
    parts.push(`+${reviewed * 2 + recognized} XP Languages`);
  }
  return parts.join(' · ');
}

/** Was heute geschafft ist, für die Meldung zum Tagesziel. */
export function doneLine(reviewed: number, recognized: number): string {
  const parts = [reviewed > 0 ? `${reviewed} ${reviewed === 1 ? 'Bewertung' : 'Bewertungen'}` : null, recognized > 0 ? `${recognized} wiedererkannt` : null].filter(
    (part) => part !== null,
  );
  return parts.length === 0 ? '' : `${parts.join(', ')} heute.`;
}
