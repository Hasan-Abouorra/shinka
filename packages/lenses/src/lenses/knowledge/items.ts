/**
 * Zeilen der Wissens-Lens in `quest_items`: Quellen, Teilfragen und Einträge der Zeitleiste. Eigene Datei,
 * damit die Regeln in `research.ts` die Typen nutzen, ohne einen Zyklus mit `index.ts` zu bilden.
 */
import { z } from 'zod';
import { singleLineText } from '../../primitives';

export const sourceItemV1 = z.strictObject({
  v: z.literal(1),
  title: singleLineText(300),
  author: singleLineText(200).optional(),
  sourceType: z.enum(['book', 'article', 'paper', 'video', 'web']),
  pagesTotal: z.int().min(1).max(100_000).optional(),
  pagesRead: z.int().min(0).max(100_000).optional(),
});

/** Arten einer Quelle; „primary“ steht für Primärquellen wie Gesetze, Urkunden oder Briefe (ADR 0025). */
export const SOURCE_TYPES = ['book', 'article', 'paper', 'video', 'web', 'primary'] as const;

/**
 * Seit Teil 2 von Schritt 6 (ADR 0025): Lesefortschritt in Seiten, wenn die Seitenzahl bekannt ist,
 * sonst in Prozent; dazu Primärquellen. Dass gelesene Seiten die Seitenzahl nicht übersteigen, prüft
 * `sourceProblem`.
 */
export const sourceItemV2 = z.strictObject({
  v: z.literal(2),
  title: singleLineText(300),
  author: singleLineText(200).optional(),
  sourceType: z.enum(SOURCE_TYPES),
  pagesTotal: z.int().min(1).max(100_000).optional(),
  pagesRead: z.int().min(0).max(100_000).optional(),
  percentRead: z.int().min(0).max(100).optional(),
});

/** Quellen der Version 1 passen unverändert in Version 2. */
export function upgradeSourceV1(payload: unknown): unknown {
  return { ...(payload as z.infer<typeof sourceItemV1>), v: 2 };
}

export const subquestionItemV1 = z.strictObject({
  v: z.literal(1),
  text: singleLineText(300),
  answered: z.boolean(),
});

/**
 * Seit ADR 0025 ist „beantwortet“ der Haken `done` der Zeile, wie bei Dev-Schritten: Text und Haken
 * sind dann getrennte Felder, und zwei Geräte überschreiben sich nicht gegenseitig.
 */
export const subquestionItemV2 = z.strictObject({
  v: z.literal(2),
  text: singleLineText(300),
});

/**
 * Teilfragen der Version 1 legte bis Teil 2 von Schritt 6 keine Funktion an; die App war noch nicht
 * ausgeliefert. Die Antwort steht seither im Haken der Zeile.
 */
export function upgradeSubquestionV1(payload: unknown): unknown {
  return { v: 2, text: (payload as z.infer<typeof subquestionItemV1>).text };
}

/** Eintrag der Zeitleiste zum Thema (ADR 0025): Jahr, auf Wunsch genauer, und was geschah. */
export const timelineEntryItemV1 = z.strictObject({
  v: z.literal(1),
  /** Negativ vor Christus; sortiert die Zeitleiste. */
  year: z.int().min(-9999).max(9999),
  /** Genaueres Datum wie „24. März 1933“; ersetzt in der Anzeige das Jahr. */
  dateLabel: singleLineText(40).optional(),
  text: singleLineText(300),
});

export type SourcePayload = z.infer<typeof sourceItemV2>;
export type SourceType = SourcePayload['sourceType'];
export type SubquestionPayload = z.infer<typeof subquestionItemV2>;
export type TimelineEntryPayload = z.infer<typeof timelineEntryItemV1>;
