/**
 * Wiederkehrende Quests speichern ihre Regel als RRULE nach RFC 5545 (Konzept: „Verknüpfungen und
 * Wiederholung“). Unterstützt ist die Teilmenge, die die Typerkennung erzeugt: täglich, wöchentlich,
 * monatlich oder jährlich, dazu INTERVAL und bei wöchentlichen Regeln BYDAY.
 *
 * Gerechnet wird nur mit Kalendertagen JJJJ-MM-TT. Uhrzeit und Zone eines Termins setzt die App
 * danach wieder ein (ADR 0014). Alles sind reine Funktionen ohne Uhr: „heute“ kommt vom Aufrufer.
 */
import { isLocalDay } from './events';

export const RECURRENCE_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** Wochentage in der Schreibweise von RFC 5545, beginnend mit Montag. */
export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface Recurrence {
  readonly frequency: RecurrenceFrequency;
  /** Jeder wievielte Tag, jede wievielte Woche usw.; mindestens 1. */
  readonly interval: number;
  /** Nur bei wöchentlichen Regeln, nach Wochentag sortiert; leer heißt: am Wochentag des ersten Termins. */
  readonly byDay: readonly Weekday[];
}

const DAY_MS = 86_400_000;
const INTERVAL = /^[1-9]\d{0,2}$/u;
const KNOWN_PARTS = new Set(['FREQ', 'INTERVAL', 'BYDAY']);

function unsupported(rule: string): RangeError {
  return new RangeError(`Keine unterstützte Wiederholung: ${rule}`);
}

/** Liest eine Regel wie `FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH`; alles andere lehnt sie ab. */
export function parseRecurrence(rule: string): Recurrence {
  const parts = new Map<string, string>();
  for (const part of rule.split(';')) {
    const [key, value, ...rest] = part.split('=');
    if (key === undefined || value === undefined || value === '' || rest.length > 0) {
      throw unsupported(rule);
    }
    if (!KNOWN_PARTS.has(key) || parts.has(key)) {
      throw unsupported(rule);
    }
    parts.set(key, value);
  }
  const frequency = parts.get('FREQ');
  if (frequency === undefined || !(RECURRENCE_FREQUENCIES as readonly string[]).includes(frequency)) {
    throw unsupported(rule);
  }
  const rawInterval = parts.get('INTERVAL');
  if (rawInterval !== undefined && !INTERVAL.test(rawInterval)) {
    throw unsupported(rule);
  }
  const rawDays = parts.get('BYDAY');
  let byDay: Weekday[] = [];
  if (rawDays !== undefined) {
    const days = rawDays.split(',');
    const valid = days.every((day) => (WEEKDAYS as readonly string[]).includes(day));
    if (frequency !== 'WEEKLY' || !valid || new Set(days).size !== days.length) {
      throw unsupported(rule);
    }
    byDay = WEEKDAYS.filter((day) => days.includes(day));
  }
  return {
    frequency: frequency as RecurrenceFrequency,
    interval: rawInterval === undefined ? 1 : Number(rawInterval),
    byDay,
  };
}

export function isSupportedRecurrence(rule: string): boolean {
  try {
    parseRecurrence(rule);
    return true;
  } catch {
    return false;
  }
}

function dayNumber(day: string): number {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date) / DAY_MS;
}

function dayOf(number: number): string {
  return new Date(number * DAY_MS).toISOString().slice(0, 10);
}

/** 0 für Montag bis 6 für Sonntag; der 1. Januar 1970 war ein Donnerstag. */
function weekdayIndex(number: number): number {
  return (((number + 3) % 7) + 7) % 7;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Ein Tag im Monat; gibt es ihn dort nicht, etwa den 31. im April, entfällt der Termin (RFC 5545). */
function dateIn(year: number, monthIndex: number, date: number): number | null {
  return date <= daysInMonth(year, monthIndex) ? Date.UTC(year, monthIndex, date) / DAY_MS : null;
}

/** Schutz gegen Endlosschleifen; jede unterstützte Regel findet weit vorher einen Termin. */
const MAX_STEPS = 10_000;

/**
 * Der erste Termin nach dem Tag `after`, also frühestens am Tag danach. Die Reihe beginnt mit
 * `anchor`, ihrem ersten Termin; vorher gibt es keinen. Bei wöchentlichen Regeln mit Wochentagen
 * zählen nur diese Tage, auch wenn `anchor` auf einen anderen fällt.
 */
export function nextOccurrence(rule: string | Recurrence, anchor: string, after: string): string {
  if (!isLocalDay(anchor) || !isLocalDay(after)) {
    throw new TypeError(`Kein Tag JJJJ-MM-TT: ${anchor}, ${after}`);
  }
  const recurrence = typeof rule === 'string' ? parseRecurrence(rule) : rule;
  const start = dayNumber(anchor);
  const from = Math.max(dayNumber(after) + 1, start);
  const { interval } = recurrence;

  switch (recurrence.frequency) {
    case 'DAILY': {
      return dayOf(start + Math.ceil((from - start) / interval) * interval);
    }
    case 'WEEKLY': {
      const days = recurrence.byDay.length > 0 ? recurrence.byDay.map((day) => WEEKDAYS.indexOf(day)) : [weekdayIndex(start)];
      const firstWeek = start - weekdayIndex(start);
      let week = from - weekdayIndex(from);
      for (let step = 0; step < MAX_STEPS; step += 1, week += 7) {
        if (((week - firstWeek) / 7) % interval !== 0) {
          continue;
        }
        const found = days.map((day) => week + day).find((candidate) => candidate >= from);
        if (found !== undefined) {
          return dayOf(found);
        }
      }
      break;
    }
    case 'MONTHLY':
    case 'YEARLY': {
      const first = new Date(start * DAY_MS);
      const [year, monthIndex, date] = [first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate()];
      const monthsPerStep = recurrence.frequency === 'MONTHLY' ? interval : 12 * interval;
      const reached = new Date(from * DAY_MS);
      const monthsUntil = (reached.getUTCFullYear() - year) * 12 + (reached.getUTCMonth() - monthIndex);
      let months = Math.max(0, Math.floor(monthsUntil / monthsPerStep) * monthsPerStep);
      for (let step = 0; step < MAX_STEPS; step += 1, months += monthsPerStep) {
        const total = monthIndex + months;
        const candidate = dateIn(year + Math.floor(total / 12), total % 12, date);
        if (candidate !== null && candidate >= from) {
          return dayOf(candidate);
        }
      }
      break;
    }
  }
  throw new RangeError(`Kein weiterer Termin für ${typeof rule === 'string' ? rule : recurrence.frequency}`);
}
