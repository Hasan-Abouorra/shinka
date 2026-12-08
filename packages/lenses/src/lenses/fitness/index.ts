/** Fitness-Lens: Trainingsfokus, geplante Dauer und Sätze. Zahlt auf FIT ein. */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { fitnessCapture } from './capture';
import { definePayloadFamily } from '../../payload';
import { singleLineText, uuidV7 } from '../../primitives';

export const fitnessQuestV1 = z.strictObject({
  v: z.literal(1),
  focus: z.enum(['strength', 'hypertrophy', 'endurance', 'mobility']).optional(),
  plannedDurationMinutes: z.int().min(1).max(600).optional(),
});

export const setItemV1 = z.strictObject({
  v: z.literal(1),
  exercise: singleLineText(80),
  reps: z.int().min(1).max(1000),
  /** `null` bei Übungen mit Körpergewicht. */
  weightKg: z.number().min(0).max(1000).nullable(),
  rpe: z.number().min(1).max(10).multipleOf(0.5).optional(),
});

export const setLoggedV1 = z.strictObject({
  v: z.literal(1),
  questId: uuidV7(),
  itemId: uuidV7(),
  reps: z.int().min(1).max(1000),
  weightKg: z.number().min(0).max(1000).nullable(),
});

export const fitnessLens = {
  id: 'fitness',
  stat: 'FIT',
  questPayload: definePayloadFamily<z.infer<typeof fitnessQuestV1>>('quest.fitness', [
    { version: 1, schema: fitnessQuestV1 },
  ]),
  sharedItems: [],
  items: {
    set: definePayloadFamily<z.infer<typeof setItemV1>>('item.set', [{ version: 1, schema: setItemV1 }]),
  },
  events: {
    'fitness.set_logged': definePayloadFamily('event.fitness.set_logged', [{ version: 1, schema: setLoggedV1 }]),
  },
  capture: fitnessCapture,
} as const satisfies LensModule;

export * from './capture';
