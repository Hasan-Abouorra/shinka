/**
 * Logik der Dev-Lens ohne UI und ohne Datenbank (ADR 0023): das Ereignis „Schritt erledigt“, die
 * Aktivitäts-Heatmap und die erledigten Story Points der Woche. Die App liest Ereignisse und Zeilen,
 * diese Funktionen rechnen daraus, was die Lens zeigt.
 */
import { dedupKeyFor, localDayOf, type EntityId, type EventPayloads } from '@shinka/core';
import { addDays, weekdayOf } from '../../capture/when';

/** So viele Wochen zeigt die Heatmap, die laufende eingeschlossen. */
export const HEATMAP_WEEKS = 16;

export interface StepCompleted {
  readonly type: 'dev.step_completed';
  readonly occurredAt: string;
  readonly localDay: string;
  readonly dedupKey: string;
  readonly payload: EventPayloads['dev.step_completed'];
}

/**
 * Ereignis zu einem abgehakten Schritt. Der Schlüssel enthält nur die ID des Schritts: Jeder Schritt
 * bringt seine 20 DEV einmal, auch wenn man ihn wieder öffnet oder eine wiederkehrende Quest ihn
 * zurücksetzt (ADR 0023, Punkt 3).
 */
export function stepCompletedEvent(
  questId: string,
  itemId: string,
  context: { readonly now: string; readonly timeZone: string },
): StepCompleted {
  const payload: EventPayloads['dev.step_completed'] = { v: 1, questId: questId as EntityId, itemId: itemId as EntityId };
  const dedupKey = dedupKeyFor('dev.step_completed', payload);
  if (dedupKey === null) {
    throw new Error('dev.step_completed braucht einen fachlichen Schlüssel');
  }
  return {
    type: 'dev.step_completed',
    occurredAt: context.now,
    localDay: localDayOf(context.now, context.timeZone),
    dedupKey,
    payload,
  };
}

/** Montag der Woche eines Tages. */
export function weekStartOf(day: string): string {
  return addDays(day, -weekdayOf(day));
}

/** Stufe einer Zelle: 0 ohne Aktivität, dann 1 bis 4 wie im Prototyp. */
export function activityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) {
    return 0;
  }
  if (count <= 2) {
    return 1;
  }
  if (count <= 4) {
    return 2;
  }
  return count <= 6 ? 3 : 4;
}

export interface HeatCell {
  readonly day: string;
  readonly count: number;
  /** `null` für Tage nach heute. */
  readonly level: 0 | 1 | 2 | 3 | 4 | null;
}

/** Erster Tag der Heatmap: Montag vor {@link HEATMAP_WEEKS} Wochen, die laufende Woche mitgezählt. */
export function heatmapStart(today: string, weeks: number = HEATMAP_WEEKS): string {
  return addDays(weekStartOf(today), -7 * (weeks - 1));
}

/**
 * Raster der Heatmap: eine Spalte je Woche von Montag bis Sonntag, die älteste links. `counts` nennt
 * Aktivitäten je Tag; fehlende Tage zählen 0.
 */
export function heatmapOf(counts: ReadonlyMap<string, number>, today: string, weeks: number = HEATMAP_WEEKS): HeatCell[][] {
  const start = heatmapStart(today, weeks);
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = addDays(start, week * 7 + weekday);
      const count = counts.get(day) ?? 0;
      return { day, count, level: day > today ? null : activityLevel(count) };
    }),
  );
}

export interface CompletedDevQuest {
  /** Fachlicher Schlüssel des Abhakens; dasselbe Abhaken zählt nur einmal. */
  readonly dedupKey: string;
  readonly localDay: string;
  /** Story Points der Quest; `null`, wenn sie keine trägt. */
  readonly storyPoints: number | null;
}

/**
 * Erledigte Story Points einer Woche (ADR 0023, Punkt 1): die Punkte aller Dev-Quests, die in dieser
 * Woche abgehakt wurden. Eine wiederkehrende Quest zählt in jedem Termin.
 */
export function storyPointsOfWeek(completions: readonly CompletedDevQuest[], today: string): number {
  const start = weekStartOf(today);
  const end = addDays(start, 7);
  const seen = new Set<string>();
  let sum = 0;
  for (const completion of completions) {
    if (completion.localDay < start || completion.localDay >= end || seen.has(completion.dedupKey)) {
      continue;
    }
    seen.add(completion.dedupKey);
    sum += completion.storyPoints ?? 0;
  }
  return sum;
}
