/**
 * Wissens-Lens: Forschungsfrage, Quellen und Teilfragen. Zahlt auf KNW ein.
 * Regeln über mehrere Felder, etwa „gelesene Seiten ≤ Gesamtseiten“, lassen sich nicht
 * verlustfrei in JSON Schema ausdrücken; sie gehören in die Domänenlogik (ADR 0006).
 */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { knowledgeCapture } from './capture';
import { definePayloadFamily } from '../../payload';
import { singleLineText, uuidV7 } from '../../primitives';

export const knowledgeQuestV1 = z.strictObject({
  v: z.literal(1),
  researchQuestion: singleLineText(300),
});

export const sourceItemV1 = z.strictObject({
  v: z.literal(1),
  title: singleLineText(300),
  author: singleLineText(200).optional(),
  sourceType: z.enum(['book', 'article', 'paper', 'video', 'web']),
  pagesTotal: z.int().min(1).max(100_000).optional(),
  pagesRead: z.int().min(0).max(100_000).optional(),
});

export const subquestionItemV1 = z.strictObject({
  v: z.literal(1),
  text: singleLineText(300),
  answered: z.boolean(),
});

export const insightCapturedV1 = z.strictObject({
  v: z.literal(1),
  questId: uuidV7(),
  noteId: uuidV7(),
});

export const knowledgeLens = {
  id: 'knowledge',
  stat: 'KNW',
  questPayload: definePayloadFamily<z.infer<typeof knowledgeQuestV1>>('quest.knowledge', [
    { version: 1, schema: knowledgeQuestV1 },
  ]),
  sharedItems: [],
  items: {
    source: definePayloadFamily<z.infer<typeof sourceItemV1>>('item.source', [{ version: 1, schema: sourceItemV1 }]),
    subquestion: definePayloadFamily<z.infer<typeof subquestionItemV1>>('item.subquestion', [
      { version: 1, schema: subquestionItemV1 },
    ]),
  },
  events: {
    'knowledge.insight_captured': definePayloadFamily('event.knowledge.insight_captured', [
      { version: 1, schema: insightCapturedV1 },
    ]),
  },
  capture: knowledgeCapture,
} as const satisfies LensModule;

export * from './capture';
