import { focusSessionEvent } from '@shinka/lenses';
import type { LocalWriter } from '@shinka/sync';

/** Minuten im Fokus an einer Quest an einem Tag. */
export const FOCUS_MINUTES_OF_DAY = `SELECT COALESCE(SUM(json_extract(payload, '$.minutes')), 0) AS minutes FROM events
WHERE type = 'focus.session_completed' AND json_extract(payload, '$.questId') = ? AND local_day = ?`;

/** Schreibt das Ereignis einer beendeten Session; unter einer Minute nichts (ADR 0023, Punkt 2). */
export async function recordFocus(writer: LocalWriter, questId: string, minutes: number, endedAt: string, timeZone: string): Promise<void> {
  const event = focusSessionEvent(questId, minutes, { now: endedAt, timeZone });
  if (event === null) {
    return;
  }
  await writer.insert('events', {
    type: event.type,
    occurred_at: event.occurredAt,
    local_day: event.localDay,
    dedup_key: event.dedupKey,
    payload: event.payload,
  });
}
