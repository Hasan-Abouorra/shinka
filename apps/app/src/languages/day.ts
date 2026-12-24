/**
 * Was heute in einer Sprache dran ist, aus den Zeilen der lokalen Datenbank (ADR 0024). Rein und ohne
 * React, damit Liste, Board und Lens dieselben Zahlen zeigen und Tests sie ohne Datenbank prüfen.
 */
import { isIsoInstant, type RecallMethod, type ReviewRating } from '@shinka/core';
import { planDay, type DayPlan, type ReviewLogEntry, type SessionCard } from '@shinka/srs';
import type { CardRow, Language, RecognitionRow, ReviewRow } from './data';

const METHODS: readonly RecallMethod[] = ['flashcard', 'typing', 'cloze', 'listening'];
const EPOCH = new Date(0).toISOString();

/**
 * Zeitpunkt aus der lokalen Datenbank als ISO 8601 mit Zone, wie FSRS ihn verlangt. PowerSync liefert
 * Zeitpunkte vom Server oft mit Leerzeichen statt „T“, sechs Nachkommastellen oder „+00“; nicht jede
 * JavaScript-Umgebung liest das. `null`, wenn kein Zeitpunkt zu erkennen ist.
 */
export function instantOf(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  let normalized = value.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  normalized = normalized.replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(/([+-]\d{2})$/, '$1:00');
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(normalized)) {
    normalized = `${normalized}Z`;
  }
  return isIsoInstant(normalized) ? normalized : null;
}

export function sessionCardOf(row: CardRow): SessionCard | null {
  if (row.direction !== 'forward' && row.direction !== 'reverse') {
    return null;
  }
  return {
    id: row.id,
    entryId: row.entry_id,
    direction: row.direction,
    createdAt: instantOf(row.created_at) ?? EPOCH,
  };
}

/** Eine Bewertung aus der Datenbank; unlesbare Zeilen fallen weg, statt den Plan zu verhindern. */
export function reviewOf(row: ReviewRow): ReviewLogEntry | null {
  const rating = Number(row.rating);
  const reviewedAt = instantOf(row.reviewed_at);
  if (![1, 2, 3, 4].includes(rating) || !METHODS.includes(row.method as RecallMethod) || reviewedAt === null) {
    return null;
  }
  return {
    id: row.id,
    cardId: row.card_id,
    rating: rating as ReviewRating,
    method: row.method as RecallMethod,
    reviewedAt,
  };
}

/** Wiedererkannte Karten aus der Datenbank; unlesbare Zeilen fallen weg. */
export function recognitionsOf(rows: readonly RecognitionRow[]): { readonly cardId: string; readonly day: string }[] {
  return rows.flatMap((row) => (row.card_id === null || row.day === null ? [] : [{ cardId: row.card_id, day: row.day }]));
}

export function planOf(
  language: Language,
  cards: readonly CardRow[],
  reviews: readonly ReviewRow[],
  context: { readonly now: string; readonly timeZone: string; readonly bonusNew?: number; readonly recognitions?: readonly RecognitionRow[] },
): DayPlan {
  return planDay({
    cards: cards.map(sessionCardOf).filter((card): card is SessionCard => card !== null),
    reviews: reviews.map(reviewOf).filter((review): review is ReviewLogEntry => review !== null),
    recognized: recognitionsOf(context.recognitions ?? []),
    now: context.now,
    timeZone: context.timeZone,
    newCardsPerDay: language.newCardsPerDay,
    ...(context.bonusNew === undefined ? {} : { bonusNew: context.bonusNew }),
    options: { desiredRetention: language.desiredRetention },
  });
}

/** Beschriftung in Liste und Board, etwa „18 fällig · 5 neu“. */
export function dayLabel(plan: DayPlan, cardCount: number): string {
  if (cardCount === 0) {
    return 'Noch keine Karten';
  }
  if (plan.goalReached) {
    return 'Tagesziel erreicht';
  }
  if (plan.dueCount === 0 && plan.newCount === 0) {
    return 'Heute nichts fällig';
  }
  return `${plan.dueCount} fällig · ${plan.newCount} neu`;
}

/** Wann eine Karte nach dieser Bewertung wieder drankommt, kurz und auf Deutsch: „in 10 Min.“, „in 3 Tagen“. */
export function intervalLabel(from: string, to: string): string {
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  if (minutes < 60) {
    return `in ${minutes} Min.`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `in ${hours} Std.`;
  }
  const days = Math.round(hours / 24);
  if (days < 31) {
    return days === 1 ? 'in 1 Tag' : `in ${days} Tagen`;
  }
  const months = Math.round(days / 30.4);
  if (months < 12) {
    return months === 1 ? 'in 1 Monat' : `in ${months} Monaten`;
  }
  const years = Math.round((days / 365) * 10) / 10;
  return `in ${String(years).replace('.', ',')} ${years === 1 ? 'Jahr' : 'Jahren'}`;
}
