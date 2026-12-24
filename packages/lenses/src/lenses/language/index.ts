/**
 * Sprach-Lens: verweist auf eine frei angelegte Sprache (E8). Karten und Bewertungen
 * liegen in eigenen Tabellen; den Kartenzustand nach FSRS berechnet jedes Gerät. Zahlt auf LNG ein.
 */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { languageCapture } from './capture';
import { definePayloadFamily } from '../../payload';
import { localDay, uuidV7 } from '../../primitives';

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

/**
 * Eine Karte richtig wiedererkannt, per Multiple Choice oder Zuordnen (ADR 0026). Ändert den Plan der
 * Karte nicht, zählt aber für heute; der fachliche Schlüssel nimmt Karte und Tag.
 */
export const cardRecognizedV1 = z.strictObject({
  v: z.literal(1),
  cardId: uuidV7(),
  day: localDay(),
  method: z.enum(['multiple_choice', 'matching']),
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
    'language.card_recognized': definePayloadFamily('event.language.card_recognized', [
      { version: 1, schema: cardRecognizedV1 },
    ]),
  },
  capture: languageCapture,
} as const satisfies LensModule;

export * from './capture';
export * from './vocab';
export * from './templates';
export * from './languages';
export * from './csv';
