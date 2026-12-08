/**
 * Wochenrhythmus statt Tageskette: Ziel sind aktive Tage pro Woche,
 * standardmäßig fünf von sieben. Ein Rasttag zählt wie ein aktiver Tag.
 * Die Serie zählt Wochen in Folge, in denen das Ziel erreicht wurde.
 */
import { isLocalDay } from './events';

export const DEFAULT_ACTIVE_DAYS_TARGET = 5;

export interface DayRecord {
  /** Kalendertag JJJJ-MM-TT in der Zeitzone des Nutzers. */
  readonly day: string;
  readonly active: boolean;
  readonly restDay: boolean;
}

export interface WeekSummary {
  /** ISO-Woche im Format JJJJ-Www, etwa 2026-W50. */
  readonly week: string;
  readonly countedDays: number;
  readonly reached: boolean;
}

/** ISO-8601-Woche eines Kalendertags. Rechnet in UTC, damit keine Zeitzone stört. */
export function isoWeekOf(day: string): string {
  if (!isLocalDay(day)) {
    throw new TypeError(`Kein gültiger Tag JJJJ-MM-TT: ${day}`);
  }
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const utc = Date.UTC(year, month - 1, date);
  const weekday = (new Date(utc).getUTCDay() + 6) % 7; // Montag = 0
  const thursday = new Date(utc + (3 - weekday) * 86_400_000);
  const isoYear = thursday.getUTCFullYear();
  const dayOfYear = (thursday.getTime() - Date.UTC(isoYear, 0, 1)) / 86_400_000;
  const week = Math.floor(dayOfYear / 7) + 1;
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

/** Die ISO-Woche direkt vor `week`. */
export function previousIsoWeek(week: string): string {
  const match = /^(\d{4})-W(\d{2})$/.exec(week);
  if (match === null) {
    throw new TypeError(`Keine ISO-Woche: ${week}`);
  }
  const year = Number(match[1]);
  const number = Number(match[2]);
  // Der Montag dieser Woche liegt drei Tage vor ihrem Donnerstag.
  const jan4 = Date.UTC(year, 0, 4);
  const mondayOfWeek1 = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 86_400_000;
  const mondayOfWeek = mondayOfWeek1 + (number - 1) * 7 * 86_400_000;
  return isoWeekOf(new Date(mondayOfWeek - 86_400_000).toISOString().slice(0, 10));
}

export function summarizeWeeks(
  days: readonly DayRecord[],
  target: number = DEFAULT_ACTIVE_DAYS_TARGET,
): ReadonlyMap<string, WeekSummary> {
  if (!Number.isInteger(target) || target < 1 || target > 7) {
    throw new RangeError(`Ziel muss zwischen 1 und 7 aktiven Tagen liegen: ${target}`);
  }
  const counted = new Map<string, Set<string>>();
  for (const record of days) {
    const week = isoWeekOf(record.day);
    const set = counted.get(week) ?? new Set<string>();
    if (record.active || record.restDay) {
      set.add(record.day);
    }
    counted.set(week, set);
  }
  const summaries = new Map<string, WeekSummary>();
  for (const [week, set] of counted) {
    summaries.set(week, { week, countedDays: set.size, reached: set.size >= target });
  }
  return summaries;
}

/**
 * Zählt Wochen in Folge mit erreichtem Ziel. Die laufende Woche zählt mit, sobald
 * ihr Ziel erreicht ist; solange sie läuft, unterbricht sie die Serie nicht.
 */
export function rhythmStreak(weeks: ReadonlyMap<string, WeekSummary>, currentWeek: string): number {
  let streak = weeks.get(currentWeek)?.reached === true ? 1 : 0;
  let week = previousIsoWeek(currentWeek);
  while (weeks.get(week)?.reached === true) {
    streak += 1;
    week = previousIsoWeek(week);
  }
  return streak;
}
