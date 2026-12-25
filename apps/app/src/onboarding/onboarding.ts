import type { StatId } from '@shinka/core';
import { captureQuest, questDraft, type LensId, type QuestDraft } from '@shinka/lenses';
import type { OnboardingAnswer } from '../account/profile';

/**
 * Kaltstart (ADR 0041): Wann Home die Karte „Willkommen“ zeigt und welche Starter-Quests das Einrichten vorschlägt.
 * Rein und ohne React.
 */

/** Interessen in der Reihenfolge der Bereiche, mit den Namen aus der App. */
export const INTERESTS: readonly { readonly stat: StatId; readonly label: string }[] = [
  { stat: 'DEV', label: 'Entwicklung' },
  { stat: 'FIT', label: 'Fitness' },
  { stat: 'LNG', label: 'Sprachen' },
  { stat: 'KNW', label: 'Wissen' },
  { stat: 'GRW', label: 'Rituale' },
];

/** Karten am Tag für die Sprache aus dem Kaltstart, wie im Konzept („20 Karten pro Tag“). */
export const STARTER_CARDS_PER_DAY = 20;

export interface Starter {
  /** Eindeutig je Vorschlag, für Auswahl und Tests. */
  readonly key: string;
  readonly stat: StatId;
  /** Satz für die Typerkennung, wie in der Schnellerfassung. */
  readonly sentence: string;
  /** Lens, wenn die Typerkennung sie aus dem Satz nicht sicher erkennt. */
  readonly lens?: LensId;
}

/** Feste Starter je Bereich (Punkt 4); Sprachen brauchen den Namen der Sprache und stehen deshalb in {@link startersFor}. */
const FIXED: Readonly<Record<Exclude<StatId, 'LNG'>, readonly Starter[]>> = {
  DEV: [{ key: 'dev-project', stat: 'DEV', sentence: 'Eigenes Projekt starten', lens: 'dev' }],
  FIT: [
    { key: 'fit-push', stat: 'FIT', sentence: 'Bankdrücken 3x8 jeden Montag' },
    { key: 'fit-pull', stat: 'FIT', sentence: 'Rudern 3x10 jeden Mittwoch' },
    { key: 'fit-legs', stat: 'FIT', sentence: 'Kniebeugen 3x8 jeden Freitag' },
  ],
  KNW: [{ key: 'knw-reading', stat: 'KNW', sentence: 'Was will ich als Nächstes lesen?', lens: 'knowledge' }],
  GRW: [{ key: 'grw-meditation', stat: 'GRW', sentence: 'Meditation 10 min täglich' }],
};

/**
 * Neu ist ein Konto, solange sein Profil keine Antwort zum Kaltstart hat und es keine Quest gibt; geprüft wird erst
 * nach dem ersten Abgleich (Punkt 2).
 */
export function showsWelcome(input: { readonly answer: OnboardingAnswer | null; readonly quests: number; readonly hasSynced: boolean }): boolean {
  return input.hasSynced && input.answer === null && input.quests === 0;
}

/** Name einer Sprache aus der Eingabe: ohne Leerzeichen am Rand, höchstens 40 Zeichen; leer heißt keine. */
export function languageNameOf(input: string): string | null {
  const name = input.trim().replace(/\s+/gu, ' ');
  return name === '' ? null : [...name].slice(0, 40).join('');
}

/** Vorschläge für die gewählten Interessen, in der Reihenfolge der Bereiche (Punkt 4). */
export function startersFor(interests: ReadonlySet<StatId>, languageName: string | null): Starter[] {
  return INTERESTS.flatMap(({ stat }) => {
    if (!interests.has(stat)) {
      return [];
    }
    if (stat === 'LNG') {
      return languageName === null ? [] : [{ key: 'lng-cards', stat, sentence: `${languageName} ${STARTER_CARDS_PER_DAY} neue Karten täglich` }];
    }
    return FIXED[stat];
  });
}

export interface StarterPlan {
  /** Quests, die das Einrichten anlegt. */
  readonly drafts: readonly QuestDraft[];
  /** Eine Sprache, die es noch nicht gibt: „Fertig“ führt zu ihrem Formular, wie die Schnellerfassung. */
  readonly language: { readonly name: string; readonly cardsPerDay: number | null } | null;
}

/**
 * Macht aus den gewählten Vorschlägen Entwürfe über die Typerkennung (Punkt 4). Eine Sprache, die es schon gibt,
 * hat ihre tägliche Quest; dann entsteht nichts Neues.
 */
export function planOf(starters: readonly Starter[], today: string, languageIdFor: (name: string | null) => string | null): StarterPlan {
  const drafts: QuestDraft[] = [];
  let language: StarterPlan['language'] = null;
  for (const starter of starters) {
    const result = captureQuest(starter.sentence, { today, ...(starter.lens === undefined ? {} : { lens: starter.lens }) });
    const draft = questDraft(result, result.title, { languageIdFor });
    if (draft.languageNeeded !== null) {
      const name = draft.languageNeeded.name;
      language = name === null ? language : { name, cardsPerDay: draft.languageNeeded.cardsPerDay };
    } else if (starter.stat !== 'LNG' && draft.valid) {
      drafts.push(draft);
    }
  }
  return { drafts, language };
}

/** Die Zeile eines Vorschlags im letzten Schritt, etwa „Bankdrücken, 3 × 8, jeden Montag“ oder die Frage selbst. */
export function starterLabel(starter: Starter): string {
  switch (starter.key) {
    case 'fit-push':
      return 'Push: Bankdrücken 3 × 8, jeden Montag';
    case 'fit-pull':
      return 'Pull: Rudern 3 × 10, jeden Mittwoch';
    case 'fit-legs':
      return 'Legs: Kniebeugen 3 × 8, jeden Freitag';
    case 'lng-cards':
      return `${starter.sentence.replace(` ${STARTER_CARDS_PER_DAY} neue Karten täglich`, '')}: ${STARTER_CARDS_PER_DAY} neue Karten am Tag`;
    case 'knw-reading':
      return 'Leseliste: Was will ich als Nächstes lesen?';
    case 'dev-project':
      return 'Eigenes Projekt starten';
    case 'grw-meditation':
      return 'Meditation, 10 Minuten am Tag';
    default:
      return starter.sentence;
  }
}
