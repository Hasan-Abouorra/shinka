import { isSupportedRecurrence, parseRecurrence, type Weekday } from '@shinka/core';
import { addDays } from '@shinka/lenses';

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
const WEEKDAY_PLURAL: Readonly<Record<Weekday, string>> = {
  MO: 'montags',
  TU: 'dienstags',
  WE: 'mittwochs',
  TH: 'donnerstags',
  FR: 'freitags',
  SA: 'samstags',
  SU: 'sonntags',
};
const WEEKDAY_ABBREVIATION: Readonly<Record<Weekday, string>> = {
  MO: 'Mo',
  TU: 'Di',
  WE: 'Mi',
  TH: 'Do',
  FR: 'Fr',
  SA: 'Sa',
  SU: 'So',
};

function parts(day: string): [number, number, number] {
  return day.split('-').map(Number) as [number, number, number];
}

/** „heute“, „morgen“, „Mo, 21.12.“, „21.12.2027“; mit Uhrzeit „heute, 18:00“. */
export function dayLabel(day: string, today: string): string {
  if (day === today) {
    return 'heute';
  }
  if (day === addDays(today, 1)) {
    return 'morgen';
  }
  if (day === addDays(today, -1)) {
    return 'gestern';
  }
  const [year, month, date] = parts(day);
  const weekday = WEEKDAY_SHORT[new Date(Date.UTC(year, month - 1, date)).getUTCDay()]!;
  const thisYear = parts(today)[0];
  const sameYear = year === thisYear;
  const close = day > addDays(today, -7) && day < addDays(today, 7);
  const text = `${date}.${month}.${sameYear ? '' : year}`;
  return close ? `${weekday}, ${text}` : text;
}

/** Uhrzeit eines Termins in seiner Zone, etwa „18:00“. */
export function timeLabel(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('de-DE', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(instant));
}

export function dueLabel(due: { due_on: string | null; due_at: string | null; due_tz: string | null }, today: string): string | null {
  if (due.due_on === null) {
    return null;
  }
  const day = dayLabel(due.due_on, today);
  return due.due_at !== null && due.due_tz !== null ? `${day}, ${timeLabel(due.due_at, due.due_tz)}` : day;
}

const FREQUENCY_TEXT = {
  DAILY: ['täglich', 'Tage'],
  WEEKLY: ['wöchentlich', 'Wochen'],
  MONTHLY: ['monatlich', 'Monate'],
  YEARLY: ['jährlich', 'Jahre'],
} as const;

/** „täglich“, „alle 2 Tage“, „montags“, „werktags“, „Mo, Do alle 2 Wochen“. */
export function recurrenceLabel(rule: string | null): string | null {
  if (rule === null || rule === '') {
    return null;
  }
  if (!isSupportedRecurrence(rule)) {
    return 'wiederkehrend';
  }
  const { frequency, interval, byDay } = parseRecurrence(rule);
  const [single, plural] = FREQUENCY_TEXT[frequency];
  const every = interval === 1 ? single : `alle ${interval} ${plural}`;
  if (byDay.length === 0) {
    return every;
  }
  const days =
    byDay.join(',') === 'MO,TU,WE,TH,FR'
      ? 'werktags'
      : byDay.length === 1
        ? WEEKDAY_PLURAL[byDay[0]!]
        : byDay.map((day) => WEEKDAY_ABBREVIATION[day]).join(', ');
  return interval === 1 ? days : `${days}, ${every}`;
}

/** P1 ist die höchste Stufe, wie im Prototyp; 0 heißt keine Priorität. */
export function priorityLabel(priority: number): string | null {
  return priority >= 1 && priority <= 3 ? `P${4 - priority}` : null;
}

/** Status in Worten; Backlog ist `open` (E17, ADR 0021). */
export function statusLabel(status: string): string {
  switch (status) {
    case 'open':
      return 'Backlog';
    case 'active':
      return 'Aktiv';
    case 'review':
      return 'Review';
    case 'done':
      return 'Erledigt';
    case 'archived':
      return 'Archiviert';
    default:
      return status;
  }
}
