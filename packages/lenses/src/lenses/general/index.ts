/** Allgemeine Quests ohne eigene Lens: nur Schritte, keine Stat. Zählen für die Tagesregel der XP. */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { generalCapture } from './capture';
import { definePayloadFamily } from '../../payload';

export const generalQuestV1 = z.strictObject({
  v: z.literal(1),
});

export const generalLens = {
  id: 'general',
  stat: null,
  questPayload: definePayloadFamily<z.infer<typeof generalQuestV1>>('quest.general', [
    { version: 1, schema: generalQuestV1 },
  ]),
  sharedItems: ['step'],
  items: {},
  events: {},
  capture: generalCapture,
} as const satisfies LensModule;

export * from './capture';
