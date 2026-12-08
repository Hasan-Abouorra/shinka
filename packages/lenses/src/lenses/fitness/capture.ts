/** Woran die Schnellerfassung Fitness-Quests erkennt: Übungen, Trainingstage, Sätze und Gewichte. */
import { keywords, type LensCapture } from '../../capture/signals';
import { parseNumber, WORD_END, WORD_START } from '../../capture/text';

export interface FitnessCaptureDetails {
  readonly lens: 'fitness';
  readonly exercise: string | null;
  readonly sets: number | null;
  readonly reps: number | null;
  readonly weightKg: number | null;
  readonly distanceKm: number | null;
}

const W = WORD_START;
const E = WORD_END;
const NUMBER_BEFORE = '(?<![\\p{L}\\p{N}.,])';
const SETS_REPS = new RegExp(`${W}(\\d{1,2})\\s*[x×*]\\s*(\\d{1,3})${E}`, 'iu');
const SETS_WORDS = new RegExp(
  `${W}(\\d{1,2})\\s*(?:sätze|saetze|sets)\\s*(?:à|a|zu|mit|je|of|x)?\\s*(\\d{1,3})(?:\\s*(?:wdh|wiederholungen|reps))?${E}`,
  'iu',
);
const WEIGHT = new RegExp(`${NUMBER_BEFORE}(\\d{1,3}(?:[.,]\\d{1,2})?)\\s*kg${E}`, 'iu');
const DISTANCE = new RegExp(`${NUMBER_BEFORE}(\\d{1,3}(?:[.,]\\d{1,2})?)\\s*km${E}`, 'iu');
const WEIGHT_PART = `(?:\\s*(?:mit|@|à|a|bei|je|zu)?\\s*\\d{1,3}(?:[.,]\\d{1,2})?\\s*kg${E})?`;

/** Übungen in fester Reihenfolge; spezielle vor allgemeinen, etwa Schrägbankdrücken vor Bankdrücken. */
const EXERCISES: readonly (readonly [RegExp, string])[] = [
  [/schrägbankdrück/iu, 'Schrägbankdrücken'],
  [new RegExp(`bankdrück|${W}bench(?:\\s*press)?${E}`, 'iu'), 'Bankdrücken'],
  [new RegExp(`kreuzheb|${W}deadlifts?${E}`, 'iu'), 'Kreuzheben'],
  [new RegExp(`frontkniebeug`, 'iu'), 'Frontkniebeugen'],
  [new RegExp(`kniebeug|${W}squats?${E}`, 'iu'), 'Kniebeugen'],
  [new RegExp(`klimmz|${W}pull[\\s-]?ups?${E}`, 'iu'), 'Klimmzüge'],
  [new RegExp(`liegestütz|${W}push[\\s-]?ups?${E}`, 'iu'), 'Liegestütze'],
  [/schulterdrück/iu, 'Schulterdrücken'],
  [/langhantelrudern/iu, 'Langhantelrudern'],
  [new RegExp(`${W}rudern${E}`, 'iu'), 'Rudern'],
  [new RegExp(`${W}dips${E}`, 'iu'), 'Dips'],
  [new RegExp(`${W}plank${E}`, 'iu'), 'Plank'],
  [new RegExp(`bizepscurl|${W}curls${E}`, 'iu'), 'Bizepscurls'],
  [/trizepsdrück/iu, 'Trizepsdrücken'],
  [new RegExp(`ausfallschritt|${W}lunges${E}`, 'iu'), 'Ausfallschritte'],
  [/beinpresse/iu, 'Beinpresse'],
  [/latzieh/iu, 'Latziehen'],
  [new RegExp(`${W}hip\\s*thrusts?${E}`, 'iu'), 'Hip Thrust'],
  [new RegExp(`${W}burpees${E}`, 'iu'), 'Burpees'],
  [/wadenheb/iu, 'Wadenheben'],
];

export const fitnessCapture: LensCapture<FitnessCaptureDetails> = {
  keywords: [
    ...keywords(3, 'word', 'push day', 'pull day', 'leg day', 'beintag', 'gym', 'fitnessstudio', 'workout', 'workouts'),
    ...keywords(3, 'word', 'cardio', 'hiit', 'yoga', 'mobility', 'stretching', 'plank', 'dips', 'squats', 'squat'),
    ...keywords(3, 'word', 'deadlift', 'deadlifts', 'bench press', 'burpees', 'joggen'),
    ...keywords(3, 'word', 'jogging', 'pull ups', 'pullups', 'push ups', 'pushups', 'lunges', 'curls'),
    ...keywords(3, 'part', 'bankdrück', 'kreuzheb', 'kniebeug', 'klimmz', 'liegestütz', 'schulterdrück', 'bizeps'),
    ...keywords(3, 'part', 'trizeps', 'oberkörper', 'unterkörper', 'ganzkörper', 'krafttraining', 'beinpresse', 'latzieh'),
    ...keywords(3, 'part', 'ausfallschritt', 'wadenheb', 'hip thrust', 'marathon'),
    ...keywords(2, 'word', 'training', 'trainieren', 'sport', 'laufen', 'lauf', 'radfahren', 'rad fahren', 'fahrrad'),
    ...keywords(2, 'word', 'schwimmen', 'rudern', 'dehnen', 'sätze', 'wdh', 'wandern', 'boxen', 'klettern', 'bouldern'),
    ...keywords(2, 'word', 'tennis', 'fußball', 'basketball', 'volleyball', 'fitness', 'run', 'running', 'spinning'),
    ...keywords(1, 'word', 'wiederholungen', 'beine', 'rücken', 'bauch', 'core', 'spazieren', 'spaziergang', 'schritte'),
  ],
  patterns: [
    { label: 'Sätze × Wiederholungen', pattern: SETS_REPS, weight: 4 },
    { label: 'Sätze à Wiederholungen', pattern: SETS_WORDS, weight: 4 },
    { label: 'Gewicht in kg', pattern: WEIGHT, weight: 2 },
    { label: 'Strecke in km', pattern: DISTANCE, weight: 2 },
  ],
  titleNoise: [
    new RegExp(`${W}\\d{1,2}\\s*[x×*]\\s*\\d{1,3}${E}${WEIGHT_PART}`, 'iu'),
    new RegExp(SETS_WORDS.source + WEIGHT_PART, 'iu'),
    new RegExp(`(?:${W}(?:mit|bei|je)\\s+|@\\s*)?${NUMBER_BEFORE}\\d{1,3}(?:[.,]\\d{1,2})?\\s*kg${E}`, 'iu'),
  ],
  extract(input) {
    const setsReps = SETS_REPS.exec(input) ?? SETS_WORDS.exec(input);
    const weight = WEIGHT.exec(input);
    const distance = DISTANCE.exec(input);
    return {
      lens: 'fitness',
      exercise: EXERCISES.find(([pattern]) => pattern.test(input))?.[1] ?? null,
      sets: setsReps ? Number(setsReps[1]) : null,
      reps: setsReps ? Number(setsReps[2]) : null,
      weightKg: weight ? parseNumber(weight[1]!) : null,
      distanceKm: distance ? parseNumber(distance[1]!) : null,
    };
  },
};
