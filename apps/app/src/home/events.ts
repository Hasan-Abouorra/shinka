import { EVENT_TYPES, type AnyDomainEvent } from '@shinka/core';

/** Ereignisse, wie Home sie liest: Stufen, Wochenrhythmus, Balance und der erste Tag (ADR 0027). */
export const HOME_EVENTS = 'SELECT id, type, occurred_at, local_day, dedup_key, payload FROM events';

export interface EventRow {
  readonly id: string;
  readonly type: string;
  readonly occurred_at: string;
  readonly local_day: string;
  readonly dedup_key: string | null;
  readonly payload: string;
}

/** Eine Zeile als Ereignis; unbekannte Typen oder kaputte Nutzlasten bleiben außen vor. */
export function toEvent(row: EventRow, userId: string): AnyDomainEvent | null {
  if (!(EVENT_TYPES as readonly string[]).includes(row.type)) {
    return null;
  }
  try {
    return {
      id: row.id,
      userId,
      type: row.type,
      occurredAt: row.occurred_at,
      localDay: row.local_day,
      dedupKey: row.dedup_key,
      payload: JSON.parse(row.payload) as unknown,
    } as AnyDomainEvent;
  } catch {
    return null;
  }
}
