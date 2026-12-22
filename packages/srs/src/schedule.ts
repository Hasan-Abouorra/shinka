/**
 * Wiederholungsplanung nach FSRS (ADR 0008). Jede Bewertung liegt als
 * unveränderliche Zeile in `review_logs`; den Kartenzustand berechnet jedes Gerät
 * daraus neu. Deshalb hängt das Ergebnis nur von der Menge der Bewertungen ab,
 * nicht von der Reihenfolge, in der sie per Sync eintreffen.
 *
 * Zufällige Streuung der Abstände (Fuzz) bleibt aus: Ihr Startwert hängt an
 * Gleitkommazahlen, die verschiedene JavaScript-Engines im letzten Bit
 * unterschiedlich berechnen können. Telefon und Web würden sonst andere Termine zeigen.
 */
import { isIsoInstant, type RecallMethod, type ReviewRating } from '@shinka/core';
import { createEmptyCard, fsrs, generatorParameters, State, type Card, type FSRS, type Grade } from 'ts-fsrs';

export interface ReviewLogEntry {
  /** UUIDv7 der Zeile in `review_logs`; dieselbe Bewertung kann mehrfach eintreffen. */
  readonly id: string;
  readonly cardId: string;
  /** 1 Nochmal, 2 Schwer, 3 Gut, 4 Leicht */
  readonly rating: ReviewRating;
  readonly method: RecallMethod;
  /** ISO-Zeitpunkt mit Zeitzone */
  readonly reviewedAt: string;
}

export interface SchedulerOptions {
  /** Ziel-Behaltensquote der Sprache; das Konzept setzt 90 % als Standard. */
  readonly desiredRetention: number;
  /** Längster Abstand in Tagen. */
  readonly maximumIntervalDays?: number;
}

export const DEFAULT_SCHEDULER_OPTIONS: SchedulerOptions = { desiredRetention: 0.9 };

export type CardPhase = 'new' | 'learning' | 'review' | 'relearning';

export interface CardSchedule {
  readonly cardId: string;
  /** Nächster Termin als ISO-Zeitpunkt in UTC. */
  readonly due: string;
  readonly phase: CardPhase;
  readonly stability: number;
  readonly difficulty: number;
  readonly reps: number;
  readonly lapses: number;
  readonly lastReview: string | null;
  /** Wie viele Bewertungen in die Berechnung eingingen, nach Entfernen doppelter. */
  readonly reviewCount: number;
}

const PHASES: Record<State, CardPhase> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
};

const STATES: Record<CardPhase, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};

function scheduler(options: SchedulerOptions): FSRS {
  const { desiredRetention, maximumIntervalDays = 36_500 } = options;
  if (!(desiredRetention >= 0.7 && desiredRetention <= 0.97)) {
    throw new RangeError(`Ziel-Behaltensquote muss zwischen 0,70 und 0,97 liegen: ${desiredRetention}`);
  }
  if (!Number.isInteger(maximumIntervalDays) || maximumIntervalDays < 1) {
    throw new RangeError(`Längster Abstand muss eine ganze Zahl ab 1 sein: ${maximumIntervalDays}`);
  }
  return fsrs(
    generatorParameters({
      request_retention: desiredRetention,
      maximum_interval: maximumIntervalDays,
      enable_fuzz: false,
    }),
  );
}

function instant(value: string, label: string): Date {
  if (!isIsoInstant(value)) {
    throw new TypeError(`${label} ist kein ISO-Zeitpunkt mit Zeitzone: ${value}`);
  }
  return new Date(value);
}

/** Feste Reihenfolge: Zeitpunkt der Bewertung, bei Gleichstand die ID. */
export function compareReviews(a: ReviewLogEntry, b: ReviewLogEntry): number {
  const byTime = Date.parse(a.reviewedAt) - Date.parse(b.reviewedAt);
  if (byTime !== 0) {
    return byTime;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function toSchedule(cardId: string, card: Card, reviewCount: number): CardSchedule {
  return {
    cardId,
    due: card.due.toISOString(),
    phase: PHASES[card.state],
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ? card.last_review.toISOString() : null,
    reviewCount,
  };
}

/** Spielt die Bewertungen einer Karte in fester Reihenfolge ab; doppelte und fremde Zeilen fallen weg. */
function replay(f: FSRS, cardId: string, createdAt: string, reviews: readonly ReviewLogEntry[]): { card: Card; count: number } {
  const byId = new Map<string, ReviewLogEntry>();
  for (const review of reviews) {
    if (review.cardId !== cardId || byId.has(review.id)) {
      continue;
    }
    if (![1, 2, 3, 4].includes(review.rating)) {
      throw new RangeError(`Bewertung muss 1 bis 4 sein: ${String(review.rating)}`);
    }
    instant(review.reviewedAt, 'reviewedAt');
    byId.set(review.id, review);
  }
  const ordered = [...byId.values()].sort(compareReviews);
  let card = createEmptyCard(instant(createdAt, 'createdAt'));
  for (const review of ordered) {
    card = f.next(card, new Date(review.reviewedAt), review.rating as Grade).card;
  }
  return { card, count: ordered.length };
}

/**
 * Berechnet den Zustand einer Karte aus allen ihren Bewertungen.
 * Bewertungen anderer Karten und doppelt eingetroffene Zeilen werden übergangen.
 */
export function scheduleCard(
  cardId: string,
  createdAt: string,
  reviews: readonly ReviewLogEntry[],
  options: SchedulerOptions = DEFAULT_SCHEDULER_OPTIONS,
): CardSchedule {
  const { card, count } = replay(scheduler(options), cardId, createdAt, reviews);
  return toSchedule(cardId, card, count);
}

/** Nächster Termin je Bewertung, wenn die Karte jetzt bewertet würde; für die Knöpfe der Karteikarte. */
export function previewRatings(
  cardId: string,
  createdAt: string,
  reviews: readonly ReviewLogEntry[],
  now: string,
  options: SchedulerOptions = DEFAULT_SCHEDULER_OPTIONS,
): Readonly<Record<ReviewRating, string>> {
  const f = scheduler(options);
  const { card } = replay(f, cardId, createdAt, reviews);
  const preview = f.repeat(card, instant(now, 'now'));
  const dueOf = (grade: Grade) => preview[grade].card.due.toISOString();
  return { 1: dueOf(1 as Grade), 2: dueOf(2 as Grade), 3: dueOf(3 as Grade), 4: dueOf(4 as Grade) };
}

export function isDue(schedule: CardSchedule, now: string): boolean {
  return Date.parse(schedule.due) <= Date.parse(now);
}

/** Wahrscheinlichkeit zwischen 0 und 1, dass die Karte jetzt noch gewusst wird; bei neuen Karten 0. */
export function retrievability(
  schedule: CardSchedule,
  now: string,
  options: SchedulerOptions = DEFAULT_SCHEDULER_OPTIONS,
): number {
  if (schedule.phase === 'new') {
    return 0;
  }
  const card: Card = {
    due: new Date(schedule.due),
    stability: schedule.stability,
    difficulty: schedule.difficulty,
    elapsed_days: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: schedule.reps,
    lapses: schedule.lapses,
    state: STATES[schedule.phase],
    last_review: schedule.lastReview ? new Date(schedule.lastReview) : undefined,
  };
  return scheduler(options).get_retrievability(card, instant(now, 'now'), false);
}

/** Eintippen: richtig zählt als Gut, ein Tippfehler als Schwer, falsch als Nochmal (Konzept, Übungsformen). */
export function ratingForTypedAnswer(result: 'correct' | 'typo' | 'wrong'): ReviewRating {
  switch (result) {
    case 'correct':
      return 3;
    case 'typo':
      return 2;
    case 'wrong':
      return 1;
  }
}

export interface DailyQueue {
  /** Alle fälligen Karten, die am längsten überfälligen zuerst. */
  readonly due: readonly CardSchedule[];
  /** Neue Karten bis zum Tagespensum, in der Reihenfolge ihres Anlegens. */
  readonly fresh: readonly CardSchedule[];
}

/**
 * Tagespensum laut Konzept: alle fälligen Karten plus eine feste Zahl neuer.
 * `alreadyIntroducedToday` zählt neue Karten, die heute schon gelernt wurden.
 */
export function dailyQueue(
  schedules: readonly CardSchedule[],
  now: string,
  newCardsPerDay: number,
  alreadyIntroducedToday = 0,
): DailyQueue {
  if (!Number.isInteger(newCardsPerDay) || newCardsPerDay < 0) {
    throw new RangeError(`Tagespensum neuer Karten muss eine ganze Zahl ab 0 sein: ${newCardsPerDay}`);
  }
  const due = schedules
    .filter((schedule) => schedule.phase !== 'new' && isDue(schedule, now))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || (a.cardId < b.cardId ? -1 : 1));
  const remaining = Math.max(0, newCardsPerDay - alreadyIntroducedToday);
  const fresh = schedules
    .filter((schedule) => schedule.phase === 'new')
    .sort((a, b) => (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0))
    .slice(0, remaining);
  return { due, fresh };
}
