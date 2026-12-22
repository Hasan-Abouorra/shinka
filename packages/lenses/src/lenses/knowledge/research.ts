/**
 * Fachliche Regeln der Wissens-Lens ohne UI (Roadmap-Schritt 6, Teil 2; ADR 0025): Lesefortschritt
 * je Quelle, die Zeile in Liste und Board, Jahre der Zeitleiste und das Ereignis für eine festgehaltene
 * Erkenntnis.
 */
import { dedupKeyFor, localDayOf, type EntityId, type EventPayloads } from '@shinka/core';
import type { SourcePayload, SourceType, TimelineEntryPayload } from './items';

/** Höchstlänge einer Erkenntnis, wie `notes.body`. */
export const MAX_INSIGHT_LENGTH = 10_000;
/** Höchstlänge der Stelle oder Seite einer Erkenntnis. */
export const MAX_PLACE_LENGTH = 60;
/** Schrittweite des Fortschritts in Prozent, wie im Prototyp. */
export const PERCENT_STEP = 5;

export const SOURCE_TYPE_LABELS: Readonly<Record<SourceType, string>> = {
  book: 'Buch',
  article: 'Artikel',
  paper: 'Paper',
  video: 'Video',
  web: 'Web',
  primary: 'Primärquelle',
};

/** Ob der Fortschritt einer Quelle in Seiten zählt; sonst in Prozent (Entscheidung von Hasan, ADR 0025). */
export function countsPages(source: Pick<SourcePayload, 'pagesTotal'>): boolean {
  return source.pagesTotal !== undefined;
}

/** Gelesener Anteil in Prozent, 0 bis 100; ohne Angabe 0. */
export function sourcePercent(source: Pick<SourcePayload, 'pagesTotal' | 'pagesRead' | 'percentRead'>): number {
  if (source.pagesTotal !== undefined) {
    const read = Math.min(source.pagesRead ?? 0, source.pagesTotal);
    return Math.round((read / source.pagesTotal) * 100);
  }
  return Math.min(100, Math.max(0, source.percentRead ?? 0));
}

/** Regeln über mehrere Felder, die JSON Schema nicht ausdrückt (ADR 0006); `null`, wenn alles passt. */
export function sourceProblem(source: SourcePayload): string | null {
  if (source.pagesRead !== undefined && source.pagesTotal === undefined) {
    return 'Gelesene Seiten brauchen die Seitenzahl der Quelle.';
  }
  if (source.pagesTotal !== undefined && (source.pagesRead ?? 0) > source.pagesTotal) {
    return `Gelesen sind höchstens ${source.pagesTotal} Seiten.`;
  }
  if (source.pagesTotal !== undefined && source.percentRead !== undefined) {
    return 'Mit Seitenzahl zählt der Fortschritt in Seiten, nicht in Prozent.';
  }
  return null;
}

/**
 * Neuer Fortschritt nach einem Schritt: in Seiten um `delta` Seiten, sonst in Prozent um
 * `delta` mal {@link PERCENT_STEP}; immer innerhalb der Grenzen.
 */
export function stepProgress(source: SourcePayload, delta: number): SourcePayload {
  if (source.pagesTotal !== undefined) {
    const pagesRead = Math.min(source.pagesTotal, Math.max(0, (source.pagesRead ?? 0) + delta));
    return { ...source, pagesRead };
  }
  const current = source.percentRead ?? 0;
  const snapped = delta > 0 ? Math.floor(current / PERCENT_STEP) * PERCENT_STEP : Math.ceil(current / PERCENT_STEP) * PERCENT_STEP;
  const percentRead = Math.min(100, Math.max(0, snapped + delta * PERCENT_STEP));
  return { ...source, percentRead };
}

/** Mittlerer Lesefortschritt aller Quellen einer Quest in Prozent; `null` ohne Quellen. */
export function readingProgress(sources: readonly Pick<SourcePayload, 'pagesTotal' | 'pagesRead' | 'percentRead'>[]): number | null {
  if (sources.length === 0) {
    return null;
  }
  const total = sources.reduce((sum, source) => sum + sourcePercent(source), 0);
  return Math.round(total / sources.length);
}

/** Zeile in Liste und Board, etwa „2 von 5 Teilfragen · 38 % gelesen“; `null`, wenn es nichts zu zeigen gibt. */
export function researchLabel(subquestions: { readonly total: number; readonly answered: number }, reading: number | null): string | null {
  const parts: string[] = [];
  if (subquestions.total > 0) {
    parts.push(`${subquestions.answered} von ${subquestions.total} ${subquestions.total === 1 ? 'Teilfrage' : 'Teilfragen'}`);
  }
  if (reading !== null) {
    parts.push(`${reading} % gelesen`);
  }
  return parts.length === 0 ? null : parts.join(' · ');
}

const YEAR = /^(-?)\s*(\d{1,4})\s*(v\.?\s*chr\.?|vor\s+christus|bc|bce)?$/iu;

/**
 * Jahr aus einer Eingabe wie „1919“, „-500“ oder „500 v. Chr.“; vor Christus negativ. `null`, wenn
 * kein Jahr zwischen 9999 v. Chr. und 9999 zu erkennen ist. Ein Jahr 0 gibt es nicht.
 */
export function parseYear(input: string): number | null {
  const match = YEAR.exec(input.trim().replace(/\s+/gu, ' '));
  if (match === null) {
    return null;
  }
  const value = Number(match[2]);
  if (value === 0) {
    return null;
  }
  return match[1] === '-' || match[3] !== undefined ? -value : value;
}

/** Anzeige eines Jahres: „1919“ oder „500 v. Chr.“. */
export function yearLabel(year: number): string {
  return year < 0 ? `${-year} v. Chr.` : String(year);
}

/** Was ein Eintrag der Zeitleiste als Zeit zeigt: das genauere Datum, sonst das Jahr. */
export function timelineWhen(entry: Pick<TimelineEntryPayload, 'year' | 'dateLabel'>): string {
  return entry.dateLabel ?? yearLabel(entry.year);
}

/** Zeitleiste nach Jahr; bei gleichem Jahr in der Reihenfolge der Einträge. */
export function compareTimeline(
  a: { readonly payload: Pick<TimelineEntryPayload, 'year'>; readonly position: number; readonly id: string },
  b: { readonly payload: Pick<TimelineEntryPayload, 'year'>; readonly position: number; readonly id: string },
): number {
  return a.payload.year - b.payload.year || a.position - b.position || a.id.localeCompare(b.id);
}

const READING_WORDS = /(?<![\p{L}\p{N}])(?:durchlesen|weiterlesen|nachlesen|zu ende lesen|fertig lesen|lesen|read)(?![\p{L}\p{N}])/giu;
const PAGE_PHRASE = /(?<![\p{L}\p{N}])\d{1,5}\s*(?:seiten|pages|s\.)(?![\p{L}])/giu;
const TYPE_WORDS = /^(?:das\s+|den\s+|die\s+|der\s+)?(?:buch|hörbuch|sachbuch|roman|artikel|fachartikel|paper|studie|whitepaper|video|vortrag|book|article)\s*:?\s+(?:(?:zu|zum|zur|über|about|on)\s+)?/iu;

/**
 * Titel der Quelle, die die Schnellerfassung mit anlegt: der Titel der Quest ohne Lese-Verben,
 * Seitenangabe und vorangestellte Art („Buch Clean Code lesen 450 Seiten“ wird „Clean Code“).
 */
export function sourceTitleOf(title: string): string {
  const stripped = title.replace(PAGE_PHRASE, ' ').replace(READING_WORDS, ' ').replace(/\s+/gu, ' ').trim().replace(TYPE_WORDS, '').trim();
  return stripped === '' ? title.trim() : stripped;
}

/** Ereignis „Erkenntnis festgehalten“ (15 KNW); der fachliche Schlüssel macht es je Erkenntnis einmalig. */
export function insightCapturedEvent(
  questId: string,
  noteId: string,
  context: { readonly now: string; readonly timeZone: string },
): {
  readonly type: 'knowledge.insight_captured';
  readonly occurredAt: string;
  readonly localDay: string;
  readonly dedupKey: string;
  readonly payload: EventPayloads['knowledge.insight_captured'];
} {
  const payload: EventPayloads['knowledge.insight_captured'] = { v: 1, questId: questId as EntityId, noteId: noteId as EntityId };
  const dedupKey = dedupKeyFor('knowledge.insight_captured', payload);
  if (dedupKey === null) {
    throw new Error('knowledge.insight_captured braucht einen fachlichen Schlüssel');
  }
  return {
    type: 'knowledge.insight_captured',
    occurredAt: context.now,
    localDay: localDayOf(context.now, context.timeZone),
    dedupKey,
    payload,
  };
}
