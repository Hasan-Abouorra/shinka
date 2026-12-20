import type { QuestRow } from './rows';

/** Die Felder eines Ereignisses, die der Tagesfortschritt braucht. */
export interface CompletionEventRow {
  readonly type: string;
  readonly local_day: string;
  readonly dedup_key: string;
  readonly payload: string | null;
}

export const COMPLETION_EVENTS_TODAY =
  "SELECT type, local_day, dedup_key, payload FROM events WHERE type = 'quest.completed' AND local_day = ?";

export interface TodayProgress {
  /** Heute abgehakte Termine. */
  readonly done: number;
  /** Abgehakte und noch offene Termine bis heute, überfällige eingeschlossen. */
  readonly total: number;
}

function payloadOf(raw: string | null): { questId?: unknown; occurrence?: unknown } {
  try {
    const value = JSON.parse(raw ?? '{}') as unknown;
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * „Heute: x von y erledigt“ für die Seitenleiste (Konzept: Tagesfortschritt). x zählt die heute
 * abgehakten Termine, jeden fachlichen Schlüssel einmal; bis der Server ein zweites Abhaken desselben
 * Termins verwirft, liegt es lokal doppelt vor (ADR 0005). Eine einmalige Quest, die danach wieder
 * geöffnet wurde, zählt nicht mehr.
 * y nimmt die offenen Quests hinzu, die heute fällig oder überfällig sind.
 */
export function todayProgress(quests: readonly QuestRow[], events: readonly CompletionEventRow[], today: string): TodayProgress {
  const byId = new Map(quests.map((quest) => [quest.id, quest]));
  const keys = new Set<string>();
  for (const event of events) {
    if (event.type !== 'quest.completed' || event.local_day !== today) {
      continue;
    }
    const payload = payloadOf(event.payload);
    const quest = typeof payload.questId === 'string' ? byId.get(payload.questId) : undefined;
    if (payload.occurrence !== 'once' || quest === undefined || quest.status === 'done') {
      keys.add(event.dedup_key);
    }
  }
  const done = keys.size;
  const open = quests.filter(
    (quest) => quest.status !== 'done' && quest.status !== 'archived' && quest.due_on !== null && quest.due_on <= today,
  ).length;
  return { done, total: done + open };
}
