/**
 * Termine, Uhrzeiten und Wiederholungen aus der Schnellerfassung, etwa „morgen 18 Uhr“,
 * „am 12.12.“, „in drei Tagen“ oder „jeden Montag“. Gerechnet wird in Kalendertagen
 * relativ zu `today` in der Zeitzone des Nutzers; Zeitzonen kennt diese Datei nicht.
 */
import { isLocalDay } from '@shinka/core';
import { countOf, matchesOf, NUMBER_WORD_PATTERN, overlaps, spanOf, type Span, WORD_END, WORD_START } from './text';

const DAY_MS = 86_400_000;
const WEEKDAYS_DE = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'] as const;
const WEEKDAYS_EN = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const RRULE_DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
const MONTHS_DE = [
  'januar',
  'februar',
  'märz',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'dezember',
] as const;

export interface When {
  /** Erster Termin als Tag JJJJ-MM-TT, bei Wiederholungen der erste Fälligkeitstag. */
  readonly day: string | null;
  /** Uhrzeit HH:MM oder null. */
  readonly time: string | null;
  /** Wiederholung als RRULE nach RFC 5545, etwa `FREQ=WEEKLY;BYDAY=MO`. */
  readonly recurrence: string | null;
  /** Textstellen, die nicht in den Titel gehören. */
  readonly spans: readonly Span[];
}

function toUtc(day: string): number {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return fromUtc(toUtc(day) + days * DAY_MS);
}

/** Montag = 0 … Sonntag = 6 */
export function weekdayOf(day: string): number {
  return (new Date(toUtc(day)).getUTCDay() + 6) % 7;
}

function nextWeekday(today: string, weekday: number, strictlyAfter: boolean): string {
  let diff = (weekday - weekdayOf(today) + 7) % 7;
  if (diff === 0 && strictlyAfter) {
    diff = 7;
  }
  return addDays(today, diff);
}

function validDay(year: number, month: number, date: number): string | null {
  const candidate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
  if (!isLocalDay(candidate)) {
    return null;
  }
  return fromUtc(toUtc(candidate)) === candidate ? candidate : null;
}

/** Ein Datum ohne Jahr meint den nächsten solchen Tag ab heute. */
function upcoming(today: string, month: number, date: number, year: number | null): string | null {
  if (year !== null) {
    return validDay(year < 100 ? 2000 + year : year, month, date);
  }
  const thisYear = Number(today.slice(0, 4));
  const candidate = validDay(thisYear, month, date);
  if (candidate !== null && candidate >= today) {
    return candidate;
  }
  return validDay(thisYear + 1, month, date);
}

function time(hours: number, minutes: number): string | null {
  if (hours > 23 || minutes > 59) {
    return null;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function twelveHour(hours: number, minutes: number, meridiem: string): string | null {
  if (hours < 1 || hours > 12) {
    return null;
  }
  const base = hours % 12;
  return time(meridiem.toLowerCase() === 'pm' ? base + 12 : base, minutes);
}

type Found = { readonly day?: string; readonly time?: string; readonly recurrence?: string; readonly recurrenceStart?: string };

interface Rule {
  readonly pattern: RegExp;
  readonly read: (match: RegExpExecArray, today: string) => Found | null;
}

const W = WORD_START;
const E = WORD_END;
const DE_DAY = WEEKDAYS_DE.join('|');
const EN_DAY = WEEKDAYS_EN.join('|');
const MONTH = MONTHS_DE.join('|');

function weekdayIndex(name: string): number {
  const lower = name.toLowerCase();
  const de = WEEKDAYS_DE.findIndex((day) => day === lower);
  return de >= 0 ? de : WEEKDAYS_EN.findIndex((day) => day === lower);
}

function interval(unit: string): 'DAILY' | 'WEEKLY' | 'MONTHLY' {
  if (unit.startsWith('tag') || unit.startsWith('day')) {
    return 'DAILY';
  }
  return unit.startsWith('woche') || unit.startsWith('week') ? 'WEEKLY' : 'MONTHLY';
}

/** Reihenfolge zählt: Wiederholungen vor Tagen („jeden Morgen“ ist kein „morgen“), längere vor kürzeren Mustern. */
const RULES: readonly Rule[] = [
  {
    pattern: new RegExp(`${W}(?:jeden|jede|jedes|every)\\s+(${DE_DAY}|${EN_DAY})${E}`, 'iu'),
    read: (m, today) => {
      const weekday = weekdayIndex(m[1]!);
      return { recurrence: `FREQ=WEEKLY;BYDAY=${RRULE_DAYS[weekday]}`, recurrenceStart: nextWeekday(today, weekday, false) };
    },
  },
  {
    pattern: new RegExp(`${W}(${DE_DAY})s${E}`, 'iu'),
    read: (m, today) => {
      const weekday = weekdayIndex(m[1]!);
      return { recurrence: `FREQ=WEEKLY;BYDAY=${RRULE_DAYS[weekday]}`, recurrenceStart: nextWeekday(today, weekday, false) };
    },
  },
  {
    pattern: new RegExp(`${W}(?:alle|every)\\s+(\\d+|${NUMBER_WORD_PATTERN})\\s+(tage|wochen|monate|days|weeks|months)${E}`, 'iu'),
    read: (m, today) => {
      const count = countOf(m[1]!);
      if (count === null || count < 1) {
        return null;
      }
      const freq = interval(m[2]!.toLowerCase());
      return { recurrence: count === 1 ? `FREQ=${freq}` : `FREQ=${freq};INTERVAL=${count}`, recurrenceStart: today };
    },
  },
  {
    pattern: new RegExp(`${W}(?:werktags|wochentags|an\\s+werktagen|every\\s+weekday|weekdays)${E}`, 'iu'),
    read: (_m, today) => ({
      recurrence: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      recurrenceStart: weekdayOf(today) < 5 ? today : nextWeekday(today, 0, true),
    }),
  },
  {
    pattern: new RegExp(
      `${W}(?:täglich|jeden\\s+(?:tag|morgen|abend|mittag|vormittag|nachmittag)|every\\s+(?:day|morning|evening)|daily)${E}`,
      'iu',
    ),
    read: (_m, today) => ({ recurrence: 'FREQ=DAILY', recurrenceStart: today }),
  },
  {
    pattern: new RegExp(`${W}(?:wöchentlich|jede\\s+woche|every\\s+week|weekly)${E}`, 'iu'),
    read: (_m, today) => ({ recurrence: 'FREQ=WEEKLY', recurrenceStart: today }),
  },
  {
    pattern: new RegExp(`${W}(?:monatlich|jeden\\s+monat|every\\s+month|monthly)${E}`, 'iu'),
    read: (_m, today) => ({ recurrence: 'FREQ=MONTHLY', recurrenceStart: today }),
  },
  {
    pattern: new RegExp(`${W}(\\d{4})-(\\d{2})-(\\d{2})${E}`, 'u'),
    read: (m) => {
      const day = validDay(Number(m[1]), Number(m[2]), Number(m[3]));
      return day === null ? null : { day };
    },
  },
  {
    pattern: new RegExp(`${W}(?:am\\s+)?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?(?![\\p{N}.])`, 'iu'),
    read: (m, today) => {
      const day = upcoming(today, Number(m[2]), Number(m[1]), m[3] ? Number(m[3]) : null);
      return day === null ? null : { day };
    },
  },
  {
    pattern: new RegExp(`${W}(?:am\\s+)?(\\d{1,2})\\.?\\s+(${MONTH})(?:\\s+(\\d{4}))?${E}`, 'iu'),
    read: (m, today) => {
      const month = MONTHS_DE.findIndex((name) => name === m[2]!.toLowerCase()) + 1;
      const day = upcoming(today, month, Number(m[1]), m[3] ? Number(m[3]) : null);
      return day === null ? null : { day };
    },
  },
  {
    pattern: new RegExp(`${W}übermorgen${E}`, 'iu'),
    read: (_m, today) => ({ day: addDays(today, 2) }),
  },
  {
    // „heute Abend“ oder „morgen früh“ als Ganzes, damit kein „morgen“ im Titel bleibt.
    pattern: new RegExp(`${W}(heute|morgen)\\s+(?:früh|morgen|vormittag|mittag|nachmittag|abend|nacht)${E}`, 'iu'),
    read: (m, today) => ({ day: m[1]!.toLowerCase() === 'heute' ? today : addDays(today, 1) }),
  },
  {
    pattern: new RegExp(`${W}(?:heute|today|tonight)${E}`, 'iu'),
    read: (_m, today) => ({ day: today }),
  },
  {
    // „am Morgen“ und „guten Morgen“ sind Tageszeiten, kein Termin.
    pattern: new RegExp(`(?<!(?:am|guten|jeden)\\s)${W}(?:morgen|tomorrow)${E}`, 'iu'),
    read: (_m, today) => ({ day: addDays(today, 1) }),
  },
  {
    pattern: new RegExp(`${W}in\\s+(\\d+|${NUMBER_WORD_PATTERN})\\s+(tag|tagen|woche|wochen|days?|weeks?)${E}`, 'iu'),
    read: (m, today) => {
      const count = countOf(m[1]!);
      if (count === null) {
        return null;
      }
      const unit = m[2]!.toLowerCase();
      const days = unit.startsWith('tag') || unit.startsWith('day') ? count : count * 7;
      return { day: addDays(today, days) };
    },
  },
  {
    pattern: new RegExp(`${W}(?:(?:nächste|nächsten|kommende|kommenden)\\s+woche|next\\s+week)${E}`, 'iu'),
    read: (_m, today) => ({ day: nextWeekday(today, 0, true) }),
  },
  {
    pattern: new RegExp(`${W}(?:am\\s+|this\\s+)?(?:wochenende|weekend)${E}`, 'iu'),
    read: (_m, today) => ({ day: weekdayOf(today) >= 5 ? today : nextWeekday(today, 5, false) }),
  },
  {
    pattern: new RegExp(`${W}(?:(nächsten|kommenden|next)\\s+|(?:am|diesen|on)\\s+)?(${DE_DAY}|${EN_DAY})${E}`, 'iu'),
    read: (m, today) => ({ day: nextWeekday(today, weekdayIndex(m[2]!), m[1] !== undefined) }),
  },
  {
    // „7:15 pm“ gehört der 12-Stunden-Regel; „am“ bleibt hier, weil es auf Deutsch „am Montag“ heißt.
    pattern: new RegExp(`${W}(?:um\\s+|at\\s+)?(\\d{1,2}):(\\d{2})(?:\\s*uhr)?${E}(?!\\s*pm${E})`, 'iu'),
    read: (m) => {
      const value = time(Number(m[1]), Number(m[2]));
      return value === null ? null : { time: value };
    },
  },
  {
    pattern: new RegExp(`${W}(?:um\\s+)?(\\d{1,2})\\.(\\d{2})\\s*uhr${E}|${W}um\\s+(\\d{1,2})\\.(\\d{2})${E}`, 'iu'),
    read: (m) => {
      const value = time(Number(m[1] ?? m[3]), Number(m[2] ?? m[4]));
      return value === null ? null : { time: value };
    },
  },
  {
    pattern: new RegExp(`${W}(?:um\\s+)?(\\d{1,2})\\s*uhr${E}`, 'iu'),
    read: (m) => {
      const value = time(Number(m[1]), 0);
      return value === null ? null : { time: value };
    },
  },
  {
    pattern: new RegExp(`${W}(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)${E}`, 'iu'),
    read: (m) => {
      const value = twelveHour(Number(m[1]), m[2] ? Number(m[2]) : 0, m[3]!);
      return value === null ? null : { time: value };
    },
  },
  {
    pattern: new RegExp(`${W}(?:um|at)\\s+(\\d{1,2})(?![\\p{L}\\p{N}.:,])`, 'iu'),
    read: (m) => {
      const value = time(Number(m[1]), 0);
      return value === null ? null : { time: value };
    },
  },
];

/** „bis Freitag“, „until Friday“: Das Bindewort gehört zum Termin, nicht in den Titel. */
const CONNECTOR = new RegExp(`${W}(?:bis(?:\\s+(?:zum|zur|spätestens))?|spätestens|until|by)\\s+$`, 'iu');

function withConnector(input: string, span: Span): Span {
  const match = CONNECTOR.exec(input.slice(0, span.start));
  return match === null ? span : { ...span, start: match.index };
}

export function parseWhen(input: string, today: string): When {
  if (!isLocalDay(today)) {
    throw new TypeError(`today ist kein Tag JJJJ-MM-TT: ${today}`);
  }
  const spans: Span[] = [];
  let day: string | null = null;
  let clock: string | null = null;
  let recurrence: string | null = null;
  let recurrenceStart: string | null = null;

  for (const rule of RULES) {
    for (const match of matchesOf(rule.pattern, input)) {
      const span = spanOf(match);
      if (overlaps(span, spans)) {
        continue;
      }
      const found = rule.read(match, today);
      if (found === null) {
        continue;
      }
      const useful =
        (found.day !== undefined && day === null) ||
        (found.time !== undefined && clock === null) ||
        (found.recurrence !== undefined && recurrence === null);
      if (!useful) {
        continue;
      }
      if (found.day !== undefined && day === null) {
        day = found.day;
      }
      if (found.time !== undefined && clock === null) {
        clock = found.time;
      }
      if (found.recurrence !== undefined && recurrence === null) {
        recurrence = found.recurrence;
        recurrenceStart = found.recurrenceStart ?? today;
      }
      spans.push(span);
    }
  }

  const firstDay = day ?? recurrenceStart ?? (clock !== null ? today : null);
  return { day: firstDay, time: clock, recurrence, spans: spans.map((span) => withConnector(input, span)) };
}
