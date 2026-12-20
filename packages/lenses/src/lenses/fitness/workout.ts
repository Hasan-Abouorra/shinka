/**
 * Trainingslogik der Fitness-Lens ohne UI und ohne Datenbank (ADR 0022). Die App liest Übungen und
 * Sätze aus `quest_items`, diese Funktionen machen daraus den Stand der Einheit: nächster Satz,
 * „Letztes Mal“, Volumen und Bestleistungen. Sie verlassen sich auf nichts als die übergebenen Zeilen,
 * damit zwei Geräte aus denselben Daten dasselbe zeigen.
 */
import { dedupKeyFor, isUuidV7, localDayOf, timestampOfUuidV7, type EntityId, type EventPayloads } from '@shinka/core';

/** Mehr Sätze plant eine Übung nicht; „100x5“ ist eher ein Tippfehler. */
export const MAX_PLANNED_SETS = 20;
/** Pause nach einem Satz, wenn die Übung keine eigene nennt. */
export const DEFAULT_REST_SECONDS = 90;
/** Längste Pause, die eine Übung planen kann. */
export const MAX_REST_SECONDS = 900;
/** Schritt des Gewicht-Steppers; Wiederholungen ändern sich einzeln. */
export const WEIGHT_STEP_KG = 2.5;
export const MAX_WEIGHT_KG = 1000;
export const MAX_REPS = 1000;

export interface SetValues {
  readonly reps: number;
  /** `null` bei Körpergewicht. */
  readonly weightKg: number | null;
}

/** Übung des Plans, aus einer Zeile der Art `exercise`. */
export interface PlannedExercise extends SetValues {
  readonly id: string;
  readonly name: string;
  readonly sets: number;
  /** `null`, wenn die Übung keine eigene Pause nennt. */
  readonly restSeconds: number | null;
}

/** Absolvierter Satz, aus einer Zeile der Art `set`. */
export interface LoggedSet extends SetValues {
  /** UUIDv7 der Zeile; sie entsteht auf dem Gerät und ordnet die Sätze nach Zeit (ADR 0005). */
  readonly id: string;
  readonly questId: string;
  /** Übung des Plans; `null` bei Sätzen aus Version 1. */
  readonly exerciseId: string | null;
  readonly exercise: string;
  readonly occurrence: string;
}

/** Eine Einheit: das Training einer Quest an einem Termin oder, wenn sie einmalig ist, `once`. */
export interface Session {
  readonly questId: string;
  readonly occurrence: string;
}

export interface ExerciseState {
  readonly exercise: PlannedExercise;
  /** Sätze dieser Einheit, nach Zeit. */
  readonly done: readonly LoggedSet[];
  /** Sätze der letzten früheren Einheit mit dieser Übung, nach Zeit; leer beim ersten Mal. */
  readonly last: readonly LoggedSet[];
  /** Bester Satz über alle Einheiten, diese eingeschlossen; `null` ohne einen einzigen Satz. */
  readonly best: SetValues | null;
}

export interface WorkoutState {
  readonly exercises: readonly ExerciseState[];
  readonly plannedSets: number;
  /** Alle Sätze der Einheit, Zusatzsätze eingeschlossen. */
  readonly doneSets: number;
  /** Wiederholungen mal Gewicht über alle Sätze der Einheit; Körpergewicht zählt mit 0 kg. */
  readonly volume: number;
  /** Volumen derselben Übungen in ihrer jeweils letzten Einheit. */
  readonly lastVolume: number;
  /** Zeitpunkt des ersten Satzes der Einheit in Millisekunden, aus seiner UUIDv7. */
  readonly startedAt: number | null;
  /** Zeitpunkt des letzten Satzes der Einheit; Ende der Dauer, wenn das Training abgeschlossen ist. */
  readonly lastAt: number | null;
  /** Ob der Plan Übungen hat und alle geplanten Sätze absolviert sind. */
  readonly planDone: boolean;
  /** Sätze dieser Einheit, die beim Absolvieren eine neue Bestleistung ihrer Übung waren. */
  readonly records: number;
}

export interface NextSet {
  readonly exerciseId: string;
  /** Nummer des Satzes in dieser Einheit, ab 1. */
  readonly number: number;
  /** Über dem Plan: ein Zusatzsatz. */
  readonly extra: boolean;
  /** Vorschlag für die Stepper: der letzte Satz dieser Übung in der Einheit, sonst der Plan. */
  readonly values: SetValues;
  /** Satz mit derselben Nummer in der letzten Einheit, falls es ihn gab. */
  readonly last: SetValues | null;
}

/** Vergleichsform eines Übungsnamens: „ Bankdrücken“ und „bankdrücken“ sind dieselbe Übung. */
export function exerciseKey(name: string): string {
  return name.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('de-DE');
}

function byId(a: LoggedSet, b: LoggedSet): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function inSession(set: LoggedSet, session: Session): boolean {
  return set.questId === session.questId && set.occurrence === session.occurrence;
}

/** In der eigenen Einheit zählt die Übung des Plans; ältere Sätze ohne sie ordnet der Name zu. */
function ofExerciseInSession(set: LoggedSet, exercise: PlannedExercise): boolean {
  return set.exerciseId !== null ? set.exerciseId === exercise.id : exerciseKey(set.exercise) === exerciseKey(exercise.name);
}

/** Im Verlauf zählt dieselbe Übung des Plans oder derselbe Name, auch aus anderen Quests. */
function ofExerciseInHistory(set: LoggedSet, exercise: PlannedExercise): boolean {
  return set.exerciseId === exercise.id || exerciseKey(set.exercise) === exerciseKey(exercise.name);
}

/** Besser heißt schwerer; bei gleichem Gewicht mehr Wiederholungen. Körpergewicht zählt als 0 kg. */
export function isBetter(candidate: SetValues, than: SetValues): boolean {
  const a = candidate.weightKg ?? 0;
  const b = than.weightKg ?? 0;
  return a > b || (a === b && candidate.reps > than.reps);
}

export function bestOf(sets: readonly SetValues[]): SetValues | null {
  let best: SetValues | null = null;
  for (const set of sets) {
    if (best === null || isBetter(set, best)) {
      best = { reps: set.reps, weightKg: set.weightKg };
    }
  }
  return best;
}

/**
 * Ob ein Satz eine neue Bestleistung wäre. Beim allerersten Satz einer Übung gibt es nichts zu
 * übertreffen; er zählt nicht als Bestleistung.
 */
export function isRecord(values: SetValues, best: SetValues | null): boolean {
  return best !== null && isBetter(values, best);
}

export function volumeOf(sets: readonly SetValues[]): number {
  return sets.reduce((sum, set) => sum + set.reps * (set.weightKg ?? 0), 0);
}

/** Sätze der jüngsten früheren Einheit mit dieser Übung; jünger heißt: mit dem spätesten Satz. */
function lastSessionOf(exercise: PlannedExercise, sets: readonly LoggedSet[], session: Session): LoggedSet[] {
  const bySession = new Map<string, LoggedSet[]>();
  for (const set of sets) {
    if (inSession(set, session) || !ofExerciseInHistory(set, exercise)) {
      continue;
    }
    const key = `${set.questId} ${set.occurrence}`;
    const group = bySession.get(key);
    if (group === undefined) {
      bySession.set(key, [set]);
    } else {
      group.push(set);
    }
  }
  let latest: LoggedSet[] = [];
  let latestId = '';
  for (const group of bySession.values()) {
    const newest = group.reduce((max, set) => (set.id > max ? set.id : max), '');
    if (newest > latestId) {
      latestId = newest;
      latest = group;
    }
  }
  return [...latest].sort(byId);
}

/** Wie viele Sätze der Einheit beim Absolvieren besser waren als alles davor (nach Zeit). */
function recordsOf(done: readonly LoggedSet[], history: readonly LoggedSet[]): number {
  const mine = new Set(done.map((set) => set.id));
  let best: SetValues | null = null;
  let count = 0;
  for (const set of [...history].sort(byId)) {
    if (mine.has(set.id) && isRecord(set, best)) {
      count += 1;
    }
    if (best === null || isBetter(set, best)) {
      best = set;
    }
  }
  return count;
}

function timeOf(set: LoggedSet | undefined): number | null {
  return set !== undefined && isUuidV7(set.id) ? timestampOfUuidV7(set.id) : null;
}

/** Stand der Einheit aus Plan und allen bekannten Sätzen des Kontos. */
export function workoutOf(plan: readonly PlannedExercise[], sets: readonly LoggedSet[], session: Session): WorkoutState {
  const current = sets.filter((set) => inSession(set, session)).sort(byId);
  let records = 0;
  const exercises = plan.map((exercise): ExerciseState => {
    const done = current.filter((set) => ofExerciseInSession(set, exercise));
    const history = sets.filter((set) => ofExerciseInHistory(set, exercise));
    records += recordsOf(done, history);
    return { exercise, done, last: lastSessionOf(exercise, sets, session), best: bestOf(history) };
  });
  const first = current[0];
  const latest = current[current.length - 1];
  return {
    exercises,
    plannedSets: plan.reduce((sum, exercise) => sum + exercise.sets, 0),
    doneSets: current.length,
    volume: volumeOf(current),
    lastVolume: exercises.reduce((sum, state) => sum + volumeOf(state.last), 0),
    startedAt: timeOf(first),
    lastAt: timeOf(latest),
    planDone: exercises.length > 0 && exercises.every((state) => state.done.length >= state.exercise.sets),
    records,
  };
}

function nextOf(state: ExerciseState): NextSet {
  const number = state.done.length + 1;
  const previous = state.done[state.done.length - 1];
  const last = state.last[number - 1];
  return {
    exerciseId: state.exercise.id,
    number,
    extra: number > state.exercise.sets,
    values: previous === undefined
      ? { reps: state.exercise.reps, weightKg: state.exercise.weightKg }
      : { reps: previous.reps, weightKg: previous.weightKg },
    last: last === undefined ? null : { reps: last.reps, weightKg: last.weightKg },
  };
}

/**
 * Der Satz, den die Stepper zeigen. Mit gewählter Übung deren nächster Satz, auch über den Plan
 * hinaus; sonst der erste offene Satz in der Reihenfolge des Plans. `null`, wenn alles erledigt ist.
 */
export function nextSetOf(workout: WorkoutState, exerciseId: string | null): NextSet | null {
  const chosen = exerciseId === null ? undefined : workout.exercises.find((state) => state.exercise.id === exerciseId);
  if (chosen !== undefined) {
    return nextOf(chosen);
  }
  const open = workout.exercises.find((state) => state.done.length < state.exercise.sets);
  return open === undefined ? null : nextOf(open);
}

/**
 * Was nach einem weiteren Satz dieser Übung als Nächstes geplant ist: der nächste Satz derselben Übung
 * oder der erste offene Satz einer anderen. `null`, wenn der Plan danach erledigt ist; dann gibt es
 * keine Pause mehr, sondern die Zusammenfassung.
 */
export function upcomingAfter(workout: WorkoutState, exerciseId: string): { readonly exerciseId: string; readonly number: number } | null {
  for (const state of workout.exercises) {
    const done = state.done.length + (state.exercise.id === exerciseId ? 1 : 0);
    if (done < state.exercise.sets && state.exercise.id === exerciseId) {
      return { exerciseId, number: done + 1 };
    }
  }
  for (const state of workout.exercises) {
    const done = state.done.length + (state.exercise.id === exerciseId ? 1 : 0);
    if (done < state.exercise.sets) {
      return { exerciseId: state.exercise.id, number: done + 1 };
    }
  }
  return null;
}

/** Pause nach einem Satz dieser Übung in Sekunden. */
export function restSecondsOf(exercise: PlannedExercise): number {
  return exercise.restSeconds ?? DEFAULT_REST_SECONDS;
}

/**
 * Gewicht-Stepper: in Schritten von {@link WEIGHT_STEP_KG}. Unter dem ersten Schritt wird es
 * Körpergewicht (`null`); von dort aus fügt „mehr“ Zusatzgewicht hinzu.
 */
export function stepWeight(weightKg: number | null, direction: 1 | -1): number | null {
  const next = Math.round(((weightKg ?? 0) + direction * WEIGHT_STEP_KG) * 100) / 100;
  if (next <= 0) {
    return null;
  }
  return Math.min(next, MAX_WEIGHT_KG);
}

export function stepReps(reps: number, direction: 1 | -1): number {
  return Math.min(MAX_REPS, Math.max(1, reps + direction));
}

/** Nutzlast eines absolvierten Satzes (`item.set.v2`). */
export function loggedSetPayload(exercise: PlannedExercise, occurrence: string, values: SetValues) {
  return {
    v: 2 as const,
    exerciseId: exercise.id,
    exercise: exercise.name,
    occurrence,
    reps: values.reps,
    weightKg: values.weightKg,
  };
}

export interface SetLogged {
  readonly type: 'fitness.set_logged';
  readonly occurredAt: string;
  readonly localDay: string;
  readonly dedupKey: string;
  readonly payload: EventPayloads['fitness.set_logged'];
}

/**
 * Ereignis „Satz absolviert“ zu einer neuen Satz-Zeile. Der Schlüssel enthält die ID der Zeile; jeder
 * Satz bringt seine XP genau einmal, auch wenn das Ereignis zweimal hochgeladen wird (ADR 0005).
 */
export function setLoggedEvent(
  questId: string,
  itemId: string,
  values: SetValues,
  context: { readonly now: string; readonly timeZone: string },
): SetLogged {
  const payload: EventPayloads['fitness.set_logged'] = {
    v: 1,
    questId: questId as EntityId,
    itemId: itemId as EntityId,
    reps: values.reps,
    weightKg: values.weightKg,
  };
  const dedupKey = dedupKeyFor('fitness.set_logged', payload);
  if (dedupKey === null) {
    throw new Error('fitness.set_logged braucht einen fachlichen Schlüssel');
  }
  return {
    type: 'fitness.set_logged',
    occurredAt: context.now,
    localDay: localDayOf(context.now, context.timeZone),
    dedupKey,
    payload,
  };
}
