/**
 * Woran die Schnellerfassung Rituale erkennt: Journaling, Meditation, Reflexion, Reviews
 * und persönliche Routinen (E11). Diese Wörter lagen vorher bei „Allgemein“.
 */
import { keywords, type LensCapture } from '../../capture/signals';
import { normalize } from '../../capture/text';

/** Art des Rituals; bestimmt, was die Detailansicht zuerst zeigt. */
export const RITUAL_PRACTICES = ['journaling', 'meditation', 'reflection', 'review', 'routine'] as const;
export type RitualPractice = (typeof RITUAL_PRACTICES)[number];

export interface RitualCaptureDetails {
  readonly lens: 'ritual';
  readonly practice: RitualPractice;
}

/** In dieser Reihenfolge: „Wochenrückblick“ ist ein Review, „Dankbarkeitstagebuch“ Journaling. */
const PRACTICES: readonly (readonly [RitualPractice, RegExp])[] = [
  ['review', /review|(?:wochen|monats|jahres)rückblick/u],
  ['journaling', /journal|tagebuch/u],
  ['meditation', /meditat|meditier|achtsam|atemübung|mindful/u],
  ['reflection', /reflexion|reflektier|reflect|dankbar|gratitude|rückblick/u],
];
// Alles andere ist eine persönliche Routine.

export const ritualCapture: LensCapture<RitualCaptureDetails> = {
  keywords: [
    ...keywords(3, 'word', 'journal', 'journaling', 'weekly review', 'monthly review', 'meditate', 'reflect'),
    ...keywords(3, 'word', 'wochenreview', 'monatsreview', 'jahresreview'),
    ...keywords(3, 'part', 'tagebuch', 'rückblick', 'reflexion'),
    ...keywords(3, 'prefix', 'meditier', 'meditation', 'reflektier', 'achtsamkeit'),
    ...keywords(2, 'part', 'ritual', 'dankbarkeit', 'atemübung'),
    ...keywords(2, 'word', 'mindfulness', 'gratitude'),
  ],
  // „Routine“ nur am Wortende: Morgenroutine ja, Routineuntersuchung nein.
  patterns: [{ label: 'Routine', pattern: /routinen?(?![\p{L}\p{N}])/u, weight: 3 }],
  titleNoise: [],
  extract(input) {
    const lower = normalize(input);
    const practice = PRACTICES.find(([, pattern]) => pattern.test(lower))?.[0] ?? 'routine';
    return { lens: 'ritual', practice };
  },
};
