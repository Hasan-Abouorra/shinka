/** Dev-Lens: Branch, Pull Request, Umgebung, Bugs und Schritte. Zahlt auf DEV ein. */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { devCapture } from './capture';
import { definePayloadFamily } from '../../payload';
import { httpsUrl, multiLineText, singleLineText, uuidV7 } from '../../primitives';

export const devQuestV1 = z.strictObject({
  v: z.literal(1),
  branch: singleLineText(200).optional(),
  pullRequestUrl: httpsUrl(500).optional(),
  environment: z.enum(['local', 'preview', 'production']).optional(),
  storyPoints: z.int().min(0).max(100).optional(),
});

export const bugItemV1 = z.strictObject({
  v: z.literal(1),
  title: singleLineText(200),
  severity: z.enum(['P1', 'P2', 'P3']),
  reproSteps: multiLineText(4000).optional(),
});

export const stepCompletedV1 = z.strictObject({
  v: z.literal(1),
  questId: uuidV7(),
  itemId: uuidV7(),
});

export const devLens = {
  id: 'dev',
  stat: 'DEV',
  questPayload: definePayloadFamily<z.infer<typeof devQuestV1>>('quest.dev', [{ version: 1, schema: devQuestV1 }]),
  sharedItems: ['step'],
  items: {
    bug: definePayloadFamily<z.infer<typeof bugItemV1>>('item.bug', [{ version: 1, schema: bugItemV1 }]),
  },
  events: {
    'dev.step_completed': definePayloadFamily('event.dev.step_completed', [{ version: 1, schema: stepCompletedV1 }]),
  },
  capture: devCapture,
} as const satisfies LensModule;

export * from './capture';
export * from './workflow';
