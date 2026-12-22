/**
 * Tagespensum einer Sprache (Konzept, „Tagesziele, Serien und Fortschritt“; ADR 0024): alle heute
 * fälligen Karten und die neuen Karten des Tages. Was heute dran ist, ergibt sich aus den Bewertungen,
 * jedes Gerät rechnet es selbst; zwei Geräte kommen mit denselben Bewertungen zum selben Plan.
 */
import { localDayOf } from '@shinka/core';
import {
  compareReviews,
  DEFAULT_SCHEDULER_OPTIONS,
  scheduleCard,
  type CardSchedule,
  type ReviewLogEntry,
  type SchedulerOptions,
} from './schedule';

/** Eine Karte, wie das Pensum sie braucht. */
export interface SessionCard {
  readonly id: string;
  /** Eintrag, aus dem die Karte entstand; Karten desselben Eintrags sind Geschwister. */
  readonly entryId: string;
  readonly direction: 'forward' | 'reverse';
  /** Anlegen als ISO-Zeitpunkt; neue Karten kommen in dieser Reihenfolge. */
  readonly createdAt: string;
}

export interface DayPlanInput {
  readonly cards: readonly SessionCard[];
  /** Bewertungen dieser Karten; doppelte und fremde fallen weg. */
  readonly reviews: readonly ReviewLogEntry[];
  /** Jetzt als ISO-Zeitpunkt. */
  readonly now: string;
  readonly timeZone: string;
  readonly newCardsPerDay: number;
  /** Zusätzliche neue Karten nach erreichtem Tagesziel, die Bonusrunde. */
  readonly bonusNew?: number;
  /**
   * Wiedererkannte Karten mit ihrem lokalen Tag, per Multiple Choice oder Zuordnen (ADR 0026). Eine heute
   * wiedererkannte Karte, die schon gelernt ist, zählt für heute als erledigt; ihr Plan bleibt. Für neue
   * Karten zählt Wiedererkennen nicht: Sie lernt man zuerst mit einer Abruf-Übung.
   */
  readonly recognized?: readonly { readonly cardId: string; readonly day: string }[];
  readonly options?: SchedulerOptions;
}

export interface DayPlan {
  readonly today: string;
  /** Karten in der Reihenfolge, in der sie drankommen. */
  readonly queue: readonly string[];
  /** Heute noch fällige Karten, die schon einmal gelernt wurden, einschließlich solcher in Lernschritten. */
  readonly dueCount: number;
  /** Neue Karten, die heute noch drankommen. */
  readonly newCount: number;
  readonly reviewedToday: number;
  /** Heute wiedererkannte Karten, die schon gelernt waren; jede einmal. */
  readonly recognizedToday: number;
  /** Heute zum ersten Mal gelernte Karten. */
  readonly introducedToday: number;
  /**
   * Ob das Tagespensum geschafft ist: heute wurde gelernt oder wiedererkannt, nichts ist mehr fällig, und
   * die neuen Karten des Tages sind durch oder es gibt keine mehr.
   */
  readonly goalReached: boolean;
  readonly schedules: ReadonlyMap<string, CardSchedule>;
}

function groupByCard(reviews: readonly ReviewLogEntry[]): Map<string, ReviewLogEntry[]> {
  const grouped = new Map<string, ReviewLogEntry[]>();
  for (const review of reviews) {
    const list = grouped.get(review.cardId);
    if (list === undefined) {
      grouped.set(review.cardId, [review]);
    } else {
      list.push(review);
    }
  }
  return grouped;
}

function compareCreated(a: SessionCard, b: SessionCard): number {
  const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (byTime !== 0) {
    return byTime;
  }
  if (a.entryId !== b.entryId) {
    return a.entryId < b.entryId ? -1 : 1;
  }
  if (a.direction !== b.direction) {
    return a.direction === 'forward' ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Plan für heute. Reihenfolge: jetzt fällige Karten, dann neue, dann Karten, die später am Tag fällig
 * werden, etwa nach „Nochmal“. Neue Karten kommen höchstens eine je Eintrag und Tag: Die zweite
 * Richtung eines Eintrags wartet, bis an einem Tag keine Karte des Eintrags gelernt wurde.
 */
export function planDay(input: DayPlanInput): DayPlan {
  const options = input.options ?? DEFAULT_SCHEDULER_OPTIONS;
  if (!Number.isInteger(input.newCardsPerDay) || input.newCardsPerDay < 0) {
    throw new RangeError(`Tagespensum neuer Karten muss eine ganze Zahl ab 0 sein: ${input.newCardsPerDay}`);
  }
  const today = localDayOf(input.now, input.timeZone);
  const known = new Set(input.cards.map((card) => card.id));
  const reviews = input.reviews.filter((review) => known.has(review.cardId));
  const byCard = groupByCard(reviews);
  const schedules = new Map<string, CardSchedule>();
  for (const card of input.cards) {
    schedules.set(card.id, scheduleCard(card.id, card.createdAt, byCard.get(card.id) ?? [], options));
  }

  const seen = new Set<string>();
  const reviewedTodayIds = new Set<string>();
  const entriesToday = new Set<string>();
  let introducedToday = 0;
  const entryOf = new Map(input.cards.map((card) => [card.id, card.entryId]));
  for (const [cardId, list] of byCard) {
    const first = [...list].sort(compareReviews)[0]!;
    if (localDayOf(first.reviewedAt, input.timeZone) === today) {
      introducedToday += 1;
    }
    for (const review of list) {
      if (seen.has(review.id)) {
        continue;
      }
      seen.add(review.id);
      if (localDayOf(review.reviewedAt, input.timeZone) === today) {
        reviewedTodayIds.add(review.id);
        entriesToday.add(entryOf.get(cardId)!);
      }
    }
  }

  const recognizedToday = new Set(
    (input.recognized ?? [])
      .filter((entry) => entry.day === today && known.has(entry.cardId) && schedules.get(entry.cardId)!.phase !== 'new')
      .map((entry) => entry.cardId),
  );

  const nowMs = Date.parse(input.now);
  const learned = input.cards
    .map((card) => schedules.get(card.id)!)
    .filter((schedule) => schedule.phase !== 'new' && !recognizedToday.has(schedule.cardId) && localDayOf(schedule.due, input.timeZone) <= today)
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || (a.cardId < b.cardId ? -1 : 1));
  const dueNow = learned.filter((schedule) => Date.parse(schedule.due) <= nowMs).map((schedule) => schedule.cardId);
  const dueLater = learned.filter((schedule) => Date.parse(schedule.due) > nowMs).map((schedule) => schedule.cardId);

  const quota = Math.max(0, input.newCardsPerDay - introducedToday) + Math.max(0, input.bonusNew ?? 0);
  const chosenEntries = new Set<string>();
  const fresh: string[] = [];
  for (const card of [...input.cards].sort(compareCreated)) {
    if (fresh.length >= quota) {
      break;
    }
    if (schedules.get(card.id)!.phase !== 'new' || entriesToday.has(card.entryId) || chosenEntries.has(card.entryId)) {
      continue;
    }
    chosenEntries.add(card.entryId);
    fresh.push(card.id);
  }

  const dueCount = learned.length;
  return {
    today,
    queue: [...dueNow, ...fresh, ...dueLater],
    dueCount,
    newCount: fresh.length,
    reviewedToday: reviewedTodayIds.size,
    recognizedToday: recognizedToday.size,
    introducedToday,
    goalReached: reviewedTodayIds.size + recognizedToday.size > 0 && dueCount === 0 && fresh.length === 0,
    schedules,
  };
}

function nextDay(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Fällige Wiederholungen der nächsten Tage, ab morgen; heute Fälliges zählt der Plan. */
export function forecast(
  schedules: Iterable<CardSchedule>,
  today: string,
  timeZone: string,
  days = 7,
): { readonly day: string; readonly count: number }[] {
  const result = Array.from({ length: days }, (_, index) => ({ day: nextDay(today, index + 1), count: 0 }));
  const index = new Map(result.map((entry, position) => [entry.day, position]));
  for (const schedule of schedules) {
    if (schedule.phase === 'new') {
      continue;
    }
    const position = index.get(localDayOf(schedule.due, timeZone));
    if (position !== undefined) {
      result[position]!.count += 1;
    }
  }
  return result;
}

/** Wie gut ein Wort sitzt, vom ersten Kennenlernen bis „gefestigt“ ab 21 Tagen Stabilität. */
export type Mastery = 'new' | 'learning' | 'familiar' | 'mastered';

export const MASTERED_STABILITY_DAYS = 21;

const MASTERY_ORDER: readonly Mastery[] = ['new', 'learning', 'familiar', 'mastered'];

export function masteryOf(schedule: CardSchedule): Mastery {
  switch (schedule.phase) {
    case 'new':
      return 'new';
    case 'learning':
    case 'relearning':
      return 'learning';
    case 'review':
      return schedule.stability >= MASTERED_STABILITY_DAYS ? 'mastered' : 'familiar';
  }
}

/** Stufe eines Eintrags: die niedrigste seiner Karten, ein Wort sitzt erst in beiden Richtungen. */
export function entryMastery(schedules: readonly CardSchedule[]): Mastery {
  if (schedules.length === 0) {
    return 'new';
  }
  return schedules.map(masteryOf).reduce((lowest, level) =>
    MASTERY_ORDER.indexOf(level) < MASTERY_ORDER.indexOf(lowest) ? level : lowest,
  );
}
