/**
 * Ereignisse, die zu keiner einzelnen Lens gehören. Ihre Typen stehen im
 * Domänenkern (`EventPayloads`); test/type-alignment.ts prüft, dass sie passen.
 */
import { z } from 'zod';
import { definePayloadFamily } from '../payload';
import { localDay, statId, uuidV7 } from '../primitives';

export const questCompletedV1 = z.strictObject({
  v: z.literal(1),
  questId: uuidV7(),
  occurrence: z.union([z.literal('once'), localDay()]),
  stat: statId().nullable(),
  effortMinutes: z.int().min(0).max(1440),
});

export const focusSessionCompletedV1 = z.strictObject({
  v: z.literal(1),
  questId: uuidV7().nullable(),
  minutes: z.int().min(1).max(600),
});

/** Rasttag eingetragen oder zurückgenommen (ADR 0027); `day` ist der lokale Tag. */
export const restDaySetV1 = z.strictObject({
  v: z.literal(1),
  day: localDay(),
  rest: z.boolean(),
});

export const sharedEventPayloads = {
  'quest.completed': definePayloadFamily('event.quest.completed', [{ version: 1, schema: questCompletedV1 }]),
  'focus.session_completed': definePayloadFamily('event.focus.session_completed', [
    { version: 1, schema: focusSessionCompletedV1 },
  ]),
  'rhythm.rest_day_set': definePayloadFamily('event.rhythm.rest_day_set', [{ version: 1, schema: restDaySetV1 }]),
} as const;
