import {
  itemPayloads,
  MAX_INSIGHT_LENGTH,
  MAX_PLACE_LENGTH,
  parseYear,
  sourceProblem,
  yearLabel,
  type SourcePayload,
  type SourceType,
  type TimelineEntryPayload,
} from '@shinka/lenses';
import { tagsOf } from '../../languages/data';

/**
 * Formulare der Wissens-Lens (ADR 0025): Felder als Text, wie sie dastehen, und ihre Prüfung. Fehlertexte
 * sagen, was zu ändern ist.
 */

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

/** Eine Zeile ohne doppelte Leerzeichen; `null`, wenn sie leer ist oder zu lang. */
function line(text: string, max: number): string | null | 'zu lang' {
  const value = text.trim().replace(/\s+/gu, ' ');
  if (value === '') {
    return null;
  }
  return Array.from(value).length > max ? 'zu lang' : value;
}

function wholeNumber(text: string): number | null | 'keine Zahl' {
  const value = text.trim().replace(/\./gu, '');
  if (value === '') {
    return null;
  }
  return /^\d{1,6}$/u.test(value) ? Number.parseInt(value, 10) : 'keine Zahl';
}

export function parseQuestionText(text: string, what: 'Forschungsfrage' | 'Teilfrage'): Parsed<string> {
  const value = line(text, 300);
  if (value === null) {
    return { ok: false, message: `Formulier die ${what} in einer Zeile.` };
  }
  if (value === 'zu lang') {
    return { ok: false, message: `Die ${what} hat höchstens 300 Zeichen.` };
  }
  return { ok: true, value };
}

export interface InsightFields {
  readonly body: string;
  readonly place: string;
  readonly tags: string;
}

export interface ParsedInsight {
  readonly body: string;
  readonly place: string | null;
  readonly tags: readonly string[];
}

export function parseInsightFields(fields: InsightFields): Parsed<ParsedInsight> {
  const body = fields.body.trim();
  if (body === '') {
    return { ok: false, message: 'Schreib die Erkenntnis in ein paar Worten auf.' };
  }
  if (Array.from(body).length > MAX_INSIGHT_LENGTH) {
    return { ok: false, message: 'Eine Erkenntnis hat höchstens 10.000 Zeichen.' };
  }
  const place = line(fields.place, MAX_PLACE_LENGTH);
  if (place === 'zu lang') {
    return { ok: false, message: `Stelle: eine Zeile mit höchstens ${MAX_PLACE_LENGTH} Zeichen.` };
  }
  return { ok: true, value: { body, place, tags: tagsOf(fields.tags) } };
}

export interface SourceFields {
  readonly sourceType: SourceType;
  readonly title: string;
  readonly author: string;
  readonly pagesTotal: string;
  /** Gelesene Seiten, wenn die Seitenzahl bekannt ist, sonst Prozent. */
  readonly progress: string;
}

export const EMPTY_SOURCE: SourceFields = { sourceType: 'book', title: '', author: '', pagesTotal: '', progress: '' };

export function fieldsOfSource(source: SourcePayload): SourceFields {
  const pages = source.pagesTotal !== undefined;
  const progress = pages ? source.pagesRead : source.percentRead;
  return {
    sourceType: source.sourceType,
    title: source.title,
    author: source.author ?? '',
    pagesTotal: pages ? String(source.pagesTotal) : '',
    progress: progress === undefined || progress === 0 ? '' : String(progress),
  };
}

export function parseSourceFields(fields: SourceFields): Parsed<SourcePayload> {
  const title = line(fields.title, 300);
  if (title === null) {
    return { ok: false, message: 'Gib der Quelle einen Titel.' };
  }
  if (title === 'zu lang') {
    return { ok: false, message: 'Der Titel hat höchstens 300 Zeichen.' };
  }
  const author = line(fields.author, 200);
  if (author === 'zu lang') {
    return { ok: false, message: 'Autorin oder Autor: höchstens 200 Zeichen.' };
  }
  const pagesTotal = wholeNumber(fields.pagesTotal);
  if (pagesTotal === 'keine Zahl' || pagesTotal === 0 || (pagesTotal !== null && pagesTotal > 100_000)) {
    return { ok: false, message: 'Seitenzahl: eine ganze Zahl von 1 bis 100.000.' };
  }
  const progress = wholeNumber(fields.progress.replace(/\s*%$/u, ''));
  const limit = pagesTotal ?? 100;
  if (progress === 'keine Zahl' || (progress !== null && progress > limit)) {
    return {
      ok: false,
      message: pagesTotal === null ? 'Gelesen: eine ganze Zahl von 0 bis 100 Prozent.' : `Gelesen: eine ganze Zahl von 0 bis ${pagesTotal} Seiten.`,
    };
  }
  const payload: SourcePayload = {
    v: 2,
    title,
    ...(author === null ? {} : { author }),
    sourceType: fields.sourceType,
    ...(pagesTotal === null ? {} : { pagesTotal, ...(progress === null ? {} : { pagesRead: progress }) }),
    ...(pagesTotal !== null || progress === null ? {} : { percentRead: progress }),
  };
  const problem = sourceProblem(payload);
  if (problem !== null) {
    return { ok: false, message: problem };
  }
  return itemPayloads.source.current.safeParse(payload).success
    ? { ok: true, value: payload }
    : { ok: false, message: 'Diese Angaben nimmt die Wissens-Lens nicht an.' };
}

export interface TimelineFields {
  readonly year: string;
  readonly dateLabel: string;
  readonly text: string;
}

export const EMPTY_TIMELINE: TimelineFields = { year: '', dateLabel: '', text: '' };

export function fieldsOfTimelineEntry(entry: TimelineEntryPayload): TimelineFields {
  return { year: yearLabel(entry.year), dateLabel: entry.dateLabel ?? '', text: entry.text };
}

export function parseTimelineFields(fields: TimelineFields): Parsed<TimelineEntryPayload> {
  const year = parseYear(fields.year);
  if (year === null || year < -9999 || year > 9999) {
    return { ok: false, message: 'Jahr: etwa 1919 oder 44 v. Chr.' };
  }
  const dateLabel = line(fields.dateLabel, 40);
  if (dateLabel === 'zu lang') {
    return { ok: false, message: 'Datum: höchstens 40 Zeichen, etwa „24. März 1933“.' };
  }
  const text = line(fields.text, 300);
  if (text === null) {
    return { ok: false, message: 'Schreib in einer Zeile, was geschah.' };
  }
  if (text === 'zu lang') {
    return { ok: false, message: 'Was geschah: höchstens 300 Zeichen.' };
  }
  const payload: TimelineEntryPayload = { v: 1, year, ...(dateLabel === null ? {} : { dateLabel }), text };
  return itemPayloads.timeline_entry.current.safeParse(payload).success
    ? { ok: true, value: payload }
    : { ok: false, message: 'Diesen Eintrag nimmt die Zeitleiste nicht an.' };
}
