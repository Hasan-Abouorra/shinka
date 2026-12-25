import type { StatId } from '@shinka/core';
import { exerciseKey, type LoggedSet } from '@shinka/lenses';
import { weightLabel } from '../lenses/fitness/form';

/**
 * Messbare Ziele einer Kampagne (ADR 0038). Die Form entspricht der Prüfung von `campaigns.goal` in V9: Was sie
 * nicht besteht, gilt als kein Ziel.
 */
export type CampaignGoal =
  | { readonly v: 1; readonly kind: 'weight'; readonly exercise: string; readonly start: number; readonly target: number }
  | { readonly v: 1; readonly kind: 'reps'; readonly exercise: string; readonly start: number; readonly target: number }
  | { readonly v: 1; readonly kind: 'words'; readonly languageId: string; readonly target: number }
  | { readonly v: 1; readonly kind: 'streak'; readonly weeks: number };

export type GoalKind = CampaignGoal['kind'];

export const MAX_GOAL_WEIGHT_KG = 1000;
export const MAX_GOAL_REPS = 1000;
export const MAX_GOAL_WORDS = 100_000;
export const MAX_GOAL_WEEKS = 520;
export const MAX_EXERCISE_NAME = 80;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Welche Arten von Zielen ein Bereich hat; Entwicklung und Wissen haben keines (Punkt 1). */
export const GOAL_KINDS: Readonly<Record<StatId, readonly GoalKind[]>> = {
  DEV: [],
  FIT: ['weight', 'reps'],
  LNG: ['words'],
  KNW: [],
  GRW: ['streak'],
};

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isWhole(value: unknown): value is number {
  return isNumber(value) && Number.isInteger(value);
}

function hasExactly(object: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(object);
  return own.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(object, key));
}

function exerciseOk(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && [...value].length <= MAX_EXERCISE_NAME;
}

/** Liest ein Ziel aus der Spalte, als Text oder Objekt; `null`, wenn es fehlt oder die Form nicht stimmt. */
export function goalOf(raw: unknown): CampaignGoal | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const goal = value as Record<string, unknown>;
  if (goal.v !== 1) {
    return null;
  }
  switch (goal.kind) {
    case 'weight':
      return hasExactly(goal, ['v', 'kind', 'exercise', 'start', 'target']) &&
        exerciseOk(goal.exercise) &&
        isNumber(goal.start) &&
        isNumber(goal.target) &&
        goal.start >= 0 &&
        goal.target > goal.start &&
        goal.target <= MAX_GOAL_WEIGHT_KG
        ? { v: 1, kind: 'weight', exercise: goal.exercise, start: goal.start, target: goal.target }
        : null;
    case 'reps':
      return hasExactly(goal, ['v', 'kind', 'exercise', 'start', 'target']) &&
        exerciseOk(goal.exercise) &&
        isWhole(goal.start) &&
        isWhole(goal.target) &&
        goal.start >= 0 &&
        goal.target > goal.start &&
        goal.target <= MAX_GOAL_REPS
        ? { v: 1, kind: 'reps', exercise: goal.exercise, start: goal.start, target: goal.target }
        : null;
    case 'words':
      return hasExactly(goal, ['v', 'kind', 'languageId', 'target']) &&
        typeof goal.languageId === 'string' &&
        UUID.test(goal.languageId) &&
        isWhole(goal.target) &&
        goal.target >= 1 &&
        goal.target <= MAX_GOAL_WORDS
        ? { v: 1, kind: 'words', languageId: goal.languageId, target: goal.target }
        : null;
    case 'streak':
      return hasExactly(goal, ['v', 'kind', 'weeks']) && isWhole(goal.weeks) && goal.weeks >= 1 && goal.weeks <= MAX_GOAL_WEEKS
        ? { v: 1, kind: 'streak', weeks: goal.weeks }
        : null;
    default:
      return null;
  }
}

/** Ob ein Ziel zum Bereich passt; sonst gilt es nicht (Punkt 3). */
export function goalFits(goal: CampaignGoal, stat: StatId | null): boolean {
  return stat !== null && GOAL_KINDS[stat].includes(goal.kind);
}

/** Was die Ziele messen: alle Sätze, gelernte Wörter je Sprache und die Serie des Wochenrhythmus. */
export interface GoalFacts {
  readonly sets: readonly LoggedSet[];
  readonly learnedWords: ReadonlyMap<string, number>;
  readonly streak: number;
}

export interface GoalState {
  /** Stand in der Einheit des Ziels; `null` bei einer Übung ohne passenden Satz. */
  readonly current: number | null;
  /** 0 bis 1 für den Balken. */
  readonly ratio: number;
  readonly reached: boolean;
  /** Zeile unter dem Balken wie im Prototyp, etwa „Bestleistung 82,5 kg“. */
  readonly line: string;
}

function clamp(ratio: number): number {
  return Math.min(1, Math.max(0, ratio));
}

/** Bestleistung einer Übung nach ihrem Namen: schwerstes Gewicht oder meiste Wiederholungen eines Satzes. */
export function bestOfExercise(sets: readonly LoggedSet[], exercise: string, kind: 'weight' | 'reps'): number | null {
  const key = exerciseKey(exercise);
  let best: number | null = null;
  for (const set of sets) {
    if (exerciseKey(set.exercise) !== key) {
      continue;
    }
    const value = kind === 'weight' ? set.weightKg : set.reps;
    if (value !== null && (best === null || value > best)) {
      best = value;
    }
  }
  return best;
}

function count(value: number, one: string, many: string): string {
  return `${value.toLocaleString('de-DE')} ${value === 1 ? one : many}`;
}

/** Wiederholungen in Worten: „1 Wiederholung“, „20 Wiederholungen“. */
export function repsLabel(reps: number): string {
  return count(reps, 'Wiederholung', 'Wiederholungen');
}

/** Ein Wert in der Einheit einer Übung: „82,5 kg“ oder „20 Wiederholungen“. */
export function amountLabel(kind: 'weight' | 'reps', value: number): string {
  return kind === 'weight' ? weightLabel(value) : repsLabel(value);
}

/** Stand, Anteil und Zeile eines Ziels (Punkte 1 und 2). */
export function goalState(goal: CampaignGoal, facts: GoalFacts): GoalState {
  switch (goal.kind) {
    case 'weight':
    case 'reps': {
      const best = bestOfExercise(facts.sets, goal.exercise, goal.kind);
      return {
        current: best,
        ratio: best === null ? 0 : clamp((best - goal.start) / (goal.target - goal.start)),
        reached: best !== null && best >= goal.target,
        line: best === null ? `Noch kein Satz, Start ${amountLabel(goal.kind, goal.start)}` : `Bestleistung ${amountLabel(goal.kind, best)}`,
      };
    }
    case 'words': {
      const learned = facts.learnedWords.get(goal.languageId) ?? 0;
      return {
        current: learned,
        ratio: clamp(learned / goal.target),
        reached: learned >= goal.target,
        line: `${learned.toLocaleString('de-DE')} von ${count(goal.target, 'Wort', 'Wörtern')}`,
      };
    }
    case 'streak': {
      const weeks = facts.streak;
      return {
        current: weeks,
        ratio: clamp(weeks / goal.weeks),
        reached: weeks >= goal.weeks,
        line: weeks === 0 ? 'Noch keine Serie' : `Serie seit ${count(weeks, 'Woche', 'Wochen')}`,
      };
    }
  }
}

/** Das Ziel einer Kampagne in Worten für ihren Screen, etwa „100 kg Bankdrücken ab 60 kg“. */
export function goalLabel(goal: CampaignGoal, languageName: string | null): string {
  switch (goal.kind) {
    case 'weight':
    case 'reps':
      return `${amountLabel(goal.kind, goal.target)} ${goal.exercise}, Start ${amountLabel(goal.kind, goal.start)}`;
    case 'words':
      return `${count(goal.target, 'Wort', 'Wörter')} ${languageName === null ? 'in einer Sprache, die es nicht mehr gibt' : `in ${languageName}`}`;
    case 'streak':
      return `${count(goal.weeks, 'Woche', 'Wochen')} in Serie`;
  }
}

/** Zahl aus einer Eingabe mit Komma oder Punkt; `null`, wenn sie keine ist. */
export function numberInput(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** Ziele aus den Eingaben im Screen; `null` mit einem Grund, wenn etwas nicht passt. */
export function fitnessGoalFrom(
  kind: 'weight' | 'reps',
  input: { readonly exercise: string; readonly start: string; readonly target: string },
): CampaignGoal | string {
  const exercise = input.exercise.trim().replace(/\s+/gu, ' ');
  if (!exerciseOk(exercise)) {
    return `Die Übung braucht einen Namen mit höchstens ${MAX_EXERCISE_NAME} Zeichen.`;
  }
  const start = numberInput(input.start);
  const target = numberInput(input.target);
  if (start === null || target === null) {
    return 'Start und Ziel brauchen eine Zahl.';
  }
  const goal = goalOf({ v: 1, kind, exercise, start, target });
  if (goal !== null) {
    return goal;
  }
  if (kind === 'reps' && (!Number.isInteger(start) || !Number.isInteger(target))) {
    return 'Wiederholungen sind ganze Zahlen.';
  }
  if (target <= start) {
    return 'Das Ziel liegt über dem Start.';
  }
  return kind === 'weight' ? `Das Ziel liegt höchstens bei ${MAX_GOAL_WEIGHT_KG} kg.` : `Das Ziel liegt höchstens bei ${MAX_GOAL_REPS} Wiederholungen.`;
}

export function wordsGoalFrom(languageId: string | null, target: string): CampaignGoal | string {
  if (languageId === null) {
    return 'Wähl eine Sprache.';
  }
  const value = numberInput(target);
  const goal = value === null ? null : goalOf({ v: 1, kind: 'words', languageId, target: value });
  return goal ?? `Die Zahl der Wörter liegt zwischen 1 und ${MAX_GOAL_WORDS.toLocaleString('de-DE')}.`;
}

export function streakGoalFrom(weeks: string): CampaignGoal | string {
  const value = numberInput(weeks);
  const goal = value === null ? null : goalOf({ v: 1, kind: 'streak', weeks: value });
  return goal ?? `Die Serie liegt zwischen 1 und ${MAX_GOAL_WEEKS} Wochen.`;
}
