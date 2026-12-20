/**
 * Fitness-Lens: Trainingsfokus, geplante Dauer, Übungsplan und Sätze. Zahlt auf FIT ein.
 *
 * Seit Schritt 5 (ADR 0022) trennt die Lens Plan und Protokoll:
 * - `exercise` ist eine Übung des Plans mit Sätze × Wiederholungen, Gewicht und Pause.
 * - `set` ist ein absolvierter Satz, eine eigene Zeile je Satz und Einheit. Die Einheit ist bei
 *   wiederkehrenden Trainings der Termin, sonst `once`, wie beim Abhaken (ADR 0020). So bleibt der
 *   Verlauf für „Letztes Mal“, Volumen und Bestleistungen erhalten, und jeder Satz bringt seine XP
 *   über `fitness.set_logged` genau einmal.
 */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { fitnessCapture } from './capture';
import { definePayloadFamily } from '../../payload';
import { localDay, singleLineText, uuidV7 } from '../../primitives';
import { MAX_PLANNED_SETS, MAX_REPS, MAX_REST_SECONDS, MAX_WEIGHT_KG } from './workout';

export const fitnessQuestV1 = z.strictObject({
  v: z.literal(1),
  focus: z.enum(['strength', 'hypertrophy', 'endurance', 'mobility']).optional(),
  plannedDurationMinutes: z.int().min(1).max(600).optional(),
});

const reps = () => z.int().min(1).max(MAX_REPS);
/** `null` bei Übungen mit Körpergewicht. */
const weightKg = () => z.number().min(0).max(MAX_WEIGHT_KG).nullable();
const rpe = () => z.number().min(1).max(10).multipleOf(0.5);

export const exerciseItemV1 = z.strictObject({
  v: z.literal(1),
  name: singleLineText(80),
  sets: z.int().min(1).max(MAX_PLANNED_SETS),
  reps: reps(),
  weightKg: weightKg(),
  /** Pause nach jedem Satz in Sekunden; ohne Angabe 90 (`DEFAULT_REST_SECONDS`). */
  restSeconds: z.int().min(0).max(MAX_REST_SECONDS).optional(),
});

export const setItemV1 = z.strictObject({
  v: z.literal(1),
  exercise: singleLineText(80),
  reps: reps(),
  weightKg: weightKg(),
  rpe: rpe().optional(),
});

export const setItemV2 = z.strictObject({
  v: z.literal(2),
  /** Übung des Plans, zu der der Satz gehört; fehlt bei Sätzen aus Version 1. */
  exerciseId: uuidV7().optional(),
  /** Name der Übung beim Absolvieren; trägt den Verlauf, auch wenn die Übung später verschwindet. */
  exercise: singleLineText(80),
  /** Einheit: Termin eines wiederkehrenden Trainings oder `once`. */
  occurrence: z.union([z.literal('once'), localDay()]),
  reps: reps(),
  weightKg: weightKg(),
  rpe: rpe().optional(),
});

/**
 * Sätze der Version 1 legte bis Schritt 5 nur die Schnellerfassung an, als Plan ohne Einheit. Die App
 * war noch nicht ausgeliefert; die Migration ordnet solche Sätze der einmaligen Einheit zu.
 */
function upgradeSetV1(payload: unknown): unknown {
  return { ...(payload as z.infer<typeof setItemV1>), v: 2, occurrence: 'once' };
}

export const setLoggedV1 = z.strictObject({
  v: z.literal(1),
  questId: uuidV7(),
  itemId: uuidV7(),
  reps: reps(),
  weightKg: weightKg(),
});

export type ExercisePayload = z.infer<typeof exerciseItemV1>;
export type SetPayload = z.infer<typeof setItemV2>;

export const fitnessLens = {
  id: 'fitness',
  stat: 'FIT',
  questPayload: definePayloadFamily<z.infer<typeof fitnessQuestV1>>('quest.fitness', [
    { version: 1, schema: fitnessQuestV1 },
  ]),
  sharedItems: [],
  items: {
    exercise: definePayloadFamily<ExercisePayload>('item.exercise', [{ version: 1, schema: exerciseItemV1 }]),
    set: definePayloadFamily<SetPayload>('item.set', [
      { version: 1, schema: setItemV1, upgrade: upgradeSetV1 },
      { version: 2, schema: setItemV2 },
    ]),
  },
  events: {
    'fitness.set_logged': definePayloadFamily('event.fitness.set_logged', [{ version: 1, schema: setLoggedV1 }]),
  },
  capture: fitnessCapture,
} as const satisfies LensModule;

export * from './capture';
export * from './workout';
