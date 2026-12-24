/**
 * Woche auf Home (ADR 0027): Wochenrhythmus mit Rasttag, Balance der Woche und die nächsten Termine.
 * Rein und ohne React.
 */
import {
  ACTIVITY_EVENT_TYPES,
  DEFAULT_ACTIVE_DAYS_TARGET,
  STATS,
  dayRecordsOf,
  isLocalDay,
  isoWeekOf,
  restDaysOf,
  rhythmStreak,
  summarizeWeeks,
  xpByStat,
  type AnyDomainEvent,
  type RestDayChange,
  type StatId,
} from '@shinka/core';
import { addDays, weekdayOf } from '@shinka/lenses';
import type { QuestRow } from '../quests/rows';
import { daysBetween } from './episode';

const LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;

/**
 * Ein Tag der Woche: mit Fortschritt, als Rasttag, heute noch offen, vergangen ohne beides oder noch
 * nicht da. Vergangene Tage ohne Fortschritt sehen nicht anders aus als offene: kein Verlust (Konzept).
 */
export type DayState = 'active' | 'rest' | 'today' | 'open' | 'future';

export interface WeekDay {
  readonly day: string;
  readonly label: string;
  readonly state: DayState;
}

export interface RhythmView {
  readonly days: readonly WeekDay[];
  /** Aktive Tage und Rasttage dieser Woche bis heute. */
  readonly counted: number;
  readonly target: number;
  /** Wochen in Folge mit erreichtem Ziel, die laufende mitgezählt, sobald ihr Ziel steht. */
  readonly streak: number;
  readonly text: string;
  readonly streakText: string;
  readonly restToday: boolean;
}

/** Tage mit Fortschritt: jedes Ereignis außer dem Rasttag selbst macht seinen Tag aktiv. */
export function activeDaysOf(events: readonly AnyDomainEvent[]): ReadonlySet<string> {
  return new Set(events.filter((event) => ACTIVITY_EVENT_TYPES.includes(event.type)).map((event) => event.localDay));
}

/** Rasttage aus den Ereignissen; je Tag gilt die zuletzt eingetragene Änderung. */
export function restDaysFrom(events: readonly AnyDomainEvent[]): ReadonlySet<string> {
  const changes: RestDayChange[] = [];
  for (const event of events) {
    if (event.type === 'rhythm.rest_day_set' && isLocalDay(event.payload.day) && typeof event.payload.rest === 'boolean') {
      changes.push({ id: event.id, day: event.payload.day, rest: event.payload.rest, occurredAt: event.occurredAt });
    }
  }
  return restDaysOf(changes);
}

/** Montag der ISO-Woche eines Tages. */
export function mondayOf(day: string): string {
  return addDays(day, -weekdayOf(day));
}

export function rhythmView(input: {
  readonly today: string;
  readonly activeDays: ReadonlySet<string>;
  readonly restDays: ReadonlySet<string>;
  readonly target?: number;
}): RhythmView {
  const { today, activeDays, restDays } = input;
  const target = input.target ?? DEFAULT_ACTIVE_DAYS_TARGET;
  const monday = mondayOf(today);
  const days = LABELS.map((label, index): WeekDay => {
    const day = addDays(monday, index);
    const state: DayState =
      day > today ? 'future' : activeDays.has(day) ? 'active' : restDays.has(day) ? 'rest' : day === today ? 'today' : 'open';
    return { day, label, state };
  });
  const counted = days.filter((day) => day.state === 'active' || day.state === 'rest').length;
  const left = target - counted;
  const text =
    left <= 0
      ? 'Wochenziel erreicht. Erholung zählt mit.'
      : `${counted} von ${target} Tagen geschafft. ${left === 1 ? 'Ein aktiver Tag oder ein Rasttag fehlt noch.' : `Noch ${left} Tage bis zum Wochenziel.`}`;
  const weeks = summarizeWeeks(dayRecordsOf(activeDays, restDays), target);
  const streak = rhythmStreak(weeks, isoWeekOf(today));
  const streakText = streak === 0 ? 'Noch keine Serie' : streak === 1 ? 'Serie: 1 Woche' : `Serie: ${streak} Wochen`;
  return { days, counted, target, streak, text, streakText, restToday: restDays.has(today) };
}

export interface BalanceBar {
  readonly stat: StatId;
  readonly xp: number;
  /** Anteil am größten Wert der Woche, 0 bis 1. */
  readonly share: number;
}

/** Bereich eines Ereignisses für aktive Tage je Stat; Rasttage und Fokus-Sessions haben keinen (ADR 0030). */
export function statOfEvent(event: AnyDomainEvent): StatId | null {
  switch (event.type) {
    case 'quest.completed':
      return event.payload.stat;
    case 'dev.step_completed':
      return 'DEV';
    case 'fitness.set_logged':
      return 'FIT';
    case 'language.card_reviewed':
    case 'language.card_recognized':
      return 'LNG';
    case 'knowledge.insight_captured':
      return 'KNW';
    default:
      return null;
  }
}

/** Tage mit Fortschritt je Bereich unter den übergebenen Ereignissen. */
export function activeDaysByStat(events: readonly AnyDomainEvent[]): Record<StatId, number> {
  const days = new Map<StatId, Set<string>>(STATS.map((stat) => [stat, new Set<string>()]));
  for (const event of events) {
    const stat = statOfEvent(event);
    if (stat !== null) {
      days.get(stat)!.add(event.localDay);
    }
  }
  return Object.fromEntries(STATS.map((stat) => [stat, days.get(stat)!.size])) as Record<StatId, number>;
}

export interface DayBar {
  readonly stat: StatId;
  readonly days: number;
  /** Anteil am größten Wert der Woche, 0 bis 1. */
  readonly share: number;
}

/** Aktive Tage je Bereich in der laufenden ISO-Woche, von Montag bis heute; bei der Intensität „Aus“ (ADR 0030). */
export function weekActiveDays(events: readonly AnyDomainEvent[], today: string): DayBar[] {
  const monday = mondayOf(today);
  const days = activeDaysByStat(events.filter((event) => event.localDay >= monday && event.localDay <= today));
  const max = Math.max(...STATS.map((stat) => days[stat]));
  return STATS.map((stat) => ({ stat, days: days[stat], share: max === 0 ? 0 : days[stat] / max }));
}

/** XP je Bereich in der laufenden ISO-Woche, von Montag bis heute. */
export function weekBalance(events: readonly AnyDomainEvent[], today: string): BalanceBar[] {
  const monday = mondayOf(today);
  const totals = xpByStat(events.filter((event) => event.localDay >= monday && event.localDay <= today));
  const max = Math.max(...STATS.map((stat) => totals[stat]));
  return STATS.map((stat) => ({ stat, xp: totals[stat], share: max === 0 ? 0 : totals[stat] / max }));
}

/** Die nächsten offenen Quests mit Termin nach heute, nach Termin, Uhrzeit und Priorität. */
export function upcomingQuests(quests: readonly QuestRow[], today: string, limit = 3): QuestRow[] {
  return quests
    .filter((quest) => quest.status !== 'done' && quest.status !== 'archived' && quest.due_on !== null && quest.due_on > today)
    .sort(
      (a, b) =>
        a.due_on!.localeCompare(b.due_on!) ||
        (a.due_at ?? '').localeCompare(b.due_at ?? '') ||
        b.priority - a.priority ||
        a.title.localeCompare(b.title, 'de'),
    )
    .slice(0, limit);
}

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;

export interface DayMark {
  /** „Fr“ */
  readonly weekday: string;
  /** „27.“ */
  readonly date: string;
  /** „morgen“ oder „in 3 Tagen“ */
  readonly relative: string;
}

/** Wochentag, Tag im Monat und Abstand eines kommenden Termins, wie im Prototyp unter „Nächste Termine“. */
export function dayMarkOf(day: string, today: string): DayMark {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const weekday = WEEKDAY_SHORT[new Date(Date.UTC(year, month - 1, date)).getUTCDay()]!;
  const distance = daysBetween(today, day);
  return { weekday, date: `${date}.`, relative: distance === 1 ? 'morgen' : `in ${distance} Tagen` };
}
