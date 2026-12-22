/**
 * Sprach-Lens: verweist auf eine frei angelegte Sprache (E8). Karten und Bewertungen
 * liegen in eigenen Tabellen; den Kartenzustand nach FSRS berechnet jedes Gerät. Zahlt auf LNG ein.
 */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { languageCapture } from './capture';
import { definePayloadFamily } from '../../payload';
import { uuidV7 } from '../../primitives';

export const languageQuestV1 = z.strictObject({
  v: z.literal(1),
  languageId: uuidV7(),
  deckId: uuidV7().optional(),
  newCardsPerDay: z.int().min(0).max(200).optional(),
});

export const cardReviewedV1 = z.strictObject({
  v: z.literal(1),
  cardId: uuidV7(),
  rating: z.int().min(1).max(4),
  method: z.enum(['flashcard', 'typing', 'cloze', 'listening']),
});

export const languageLens = {
  id: 'language',
  stat: 'LNG',
  questPayload: definePayloadFamily<z.infer<typeof languageQuestV1>>('quest.language', [
    { version: 1, schema: languageQuestV1 },
  ]),
  sharedItems: [],
  items: {},
  events: {
    'language.card_reviewed': definePayloadFamily('event.language.card_reviewed', [
      { version: 1, schema: cardReviewedV1 },
    ]),
  },
  capture: languageCapture,
} as const satisfies LensModule;

export * from './capture';
export * from './vocab';
export * from './templates';
export * from './languages';
