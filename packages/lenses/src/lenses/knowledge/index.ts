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
import {
  sourceItemV1,
  sourceItemV2,
  subquestionItemV1,
  subquestionItemV2,
  timelineEntryItemV1,
  upgradeSourceV1,
  upgradeSubquestionV1,
  type SourcePayload,
  type SubquestionPayload,
  type TimelineEntryPayload,
} from './items';

export const knowledgeQuestV1 = z.strictObject({
  v: z.literal(1),
  researchQuestion: singleLineText(300),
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
    source: definePayloadFamily<SourcePayload>('item.source', [
      { version: 1, schema: sourceItemV1, upgrade: upgradeSourceV1 },
      { version: 2, schema: sourceItemV2 },
    ]),
    subquestion: definePayloadFamily<SubquestionPayload>('item.subquestion', [
      { version: 1, schema: subquestionItemV1, upgrade: upgradeSubquestionV1 },
      { version: 2, schema: subquestionItemV2 },
    ]),
    timeline_entry: definePayloadFamily<TimelineEntryPayload>('item.timeline_entry', [{ version: 1, schema: timelineEntryItemV1 }]),
  },
  events: {
    'knowledge.insight_captured': definePayloadFamily('event.knowledge.insight_captured', [
      { version: 1, schema: insightCapturedV1 },
    ]),
  },
  capture: knowledgeCapture,
} as const satisfies LensModule;

export * from './capture';
export * from './items';
export * from './research';
