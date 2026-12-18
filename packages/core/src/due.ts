/**
 * Fälligkeit einer Quest (E12, ADR 0014): ganztägig oder als Termin mit Zeitzone.
 *
 * - Ganztägig: nur ein Kalendertag (`due_on`).
 * - Termin: ein Zeitpunkt in UTC (`due_at`) und die IANA-Zone, in der er gilt (`due_tz`).
 *   `due_on` ist dann der Tag des Termins in dieser Zone, damit Tagesansichten beide
 *   Arten gleich abfragen. Erinnerungen und Kalender rechnen später mit Zeitpunkt und Zone.
 *
 * Umgerechnet wird mit `Intl`; der Kern bleibt ohne Abhängigkeiten. Fällt eine Uhrzeit
 * in die Lücke der Sommerzeit, gilt die spätere Uhrzeit (02:30 wird 03:30); gibt es sie
 * beim Zurückstellen zweimal, gilt die frühere. Das entspricht `compatible` in Temporal.
 */
import { isLocalDay } from './events';

export type QuestDue =
  | { readonly kind: 'none' }
  | { readonly kind: 'day'; readonly day: string }
  | { readonly kind: 'appointment'; readonly at: string; readonly timeZone: string; readonly day: string };

/** Spalten in `quests`; sie gehören zur Feldgruppe `due` und ändern sich nur gemeinsam. */
export interface DueColumns {
  readonly due_on: string | null;
  readonly due_at: string | null;
  readonly due_tz: string | null;
}

const IANA_NAME = /^(?:UTC|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+)$/u;
const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/u;
const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatters.get(timeZone);
  if (found === undefined) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, found);
  }
  return found;
}

/** IANA-Zone wie `Europe/Berlin` oder `UTC`; Offsets wie `+01:00` gelten nicht, weil sie keine Sommerzeit kennen. */
export function isTimeZone(name: string): boolean {
  if (!IANA_NAME.test(name)) {
    return false;
  }
  try {
    formatter(name);
    return true;
  } catch {
    return false;
  }
}

function requireTimeZone(name: string): void {
  if (!isTimeZone(name)) {
    throw new RangeError(`Keine IANA-Zeitzone: ${name}`);
  }
}

/** Ortszeit eines Zeitpunkts als Millisekunden, als wäre sie UTC. */
function wallClockMs(instantMs: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(new Date(instantMs))) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
}

function offsetMs(instantMs: number, timeZone: string): number {
  const rounded = Math.floor(instantMs / 1000) * 1000;
  return wallClockMs(rounded, timeZone) - rounded;
}

/** Tag JJJJ-MM-TT eines Zeitpunkts in einer Zone. */
export function localDayOf(instant: string, timeZone: string): string {
  requireTimeZone(timeZone);
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) {
    throw new TypeError(`Kein Zeitpunkt: ${instant}`);
  }
  return new Date(wallClockMs(ms, timeZone)).toISOString().slice(0, 10);
}

/** Zeitpunkt in UTC für Tag und Uhrzeit HH:MM in einer Zone, mit Regeln für die Sommerzeit. */
export function zonedInstant(day: string, time: string, timeZone: string): string {
  requireTimeZone(timeZone);
  if (!isLocalDay(day)) {
    throw new TypeError(`Kein Tag JJJJ-MM-TT: ${day}`);
  }
  const clock = CLOCK_TIME.exec(time);
  if (!clock) {
    throw new TypeError(`Keine Uhrzeit HH:MM: ${time}`);
  }
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const wall = Date.UTC(year, month - 1, date, Number(clock[1]), Number(clock[2]));
  const before = offsetMs(wall - DAY_MS, timeZone);
  const after = offsetMs(wall + DAY_MS, timeZone);
  const candidates = [...new Set([wall - before, wall - after])].filter(
    (instant) => wallClockMs(instant, timeZone) === wall,
  );
  const chosen = candidates.length > 0 ? Math.min(...candidates) : wall - before;
  return new Date(chosen).toISOString();
}

/** Fälligkeit aus Tag und optionaler Uhrzeit, etwa aus der Typerkennung. */
export function dueOf(day: string | null, time: string | null, timeZone: string): QuestDue {
  if (day === null) {
    return { kind: 'none' };
  }
  if (!isLocalDay(day)) {
    throw new TypeError(`Kein Tag JJJJ-MM-TT: ${day}`);
  }
  if (time === null) {
    return { kind: 'day', day };
  }
  const at = zonedInstant(day, time, timeZone);
  return { kind: 'appointment', at, timeZone, day: localDayOf(at, timeZone) };
}

export function dueToColumns(due: QuestDue): DueColumns {
  switch (due.kind) {
    case 'none':
      return { due_on: null, due_at: null, due_tz: null };
    case 'day':
      return { due_on: due.day, due_at: null, due_tz: null };
    case 'appointment':
      return { due_on: due.day, due_at: due.at, due_tz: due.timeZone };
  }
}

/** Liest die Spalten zurück und prüft dieselben Regeln wie die Datenbank. */
export function dueFromColumns(columns: DueColumns): QuestDue {
  const { due_on: day, due_at: at, due_tz: timeZone } = columns;
  if (at === null && timeZone === null) {
    return day === null ? { kind: 'none' } : { kind: 'day', day };
  }
  if (at === null || timeZone === null || day === null) {
    throw new TypeError('Ein Termin braucht Tag, Zeitpunkt und Zeitzone');
  }
  if (localDayOf(at, timeZone) !== day) {
    throw new RangeError(`Tag ${day} passt nicht zum Termin ${at} in ${timeZone}`);
  }
  return { kind: 'appointment', at: new Date(at).toISOString(), timeZone, day };
}
