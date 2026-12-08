/**
 * Elementarten, die mehrere Lenses führen. Listen liegen als eigene Zeilen in
 * `quest_items`, damit sich zwei Geräte ergänzen statt sich zu überschreiben (R1).
 */
import { z } from 'zod';
import { definePayloadFamily } from '../payload';
import { singleLineText } from '../primitives';

export const stepItemV1 = z.strictObject({
  v: z.literal(1),
  title: singleLineText(200),
});

export const sharedItemPayloads = {
  step: definePayloadFamily<z.infer<typeof stepItemV1>>('item.step', [{ version: 1, schema: stepItemV1 }]),
} as const;

export type SharedItemKind = keyof typeof sharedItemPayloads;
