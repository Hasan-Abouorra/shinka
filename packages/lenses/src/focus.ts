/**
 * Fokus-Session (ADR 0023, Punkt 2): eine gemeinsame Aktion aller Quests. Ihr Ereignis bringt keine
 * XP, es speist später die Personalisierung (Konzept). Zwei Sessions sind zwei Ereignisse; einen
 * fachlichen Schlüssel gibt es nicht (ADR 0005).
 */
import { localDayOf, type EntityId, type EventPayloads } from '@shinka/core';

/** Die Dauern, die die App anbietet. */
export const FOCUS_MINUTES = [25, 50] as const;
/** Längste Session, die das Ereignis annimmt. */
export const MAX_FOCUS_MINUTES = 600;

export interface FocusCompleted {
  readonly type: 'focus.session_completed';
  readonly occurredAt: string;
  readonly localDay: string;
  readonly dedupKey: null;
  readonly payload: EventPayloads['focus.session_completed'];
}

/**
 * Ereignis zu einer beendeten Session mit den gelaufenen ganzen Minuten. Unter einer Minute gibt es
 * nichts festzuhalten: `null`.
 */
export function focusSessionEvent(
  questId: string | null,
  minutes: number,
  context: { readonly now: string; readonly timeZone: string },
): FocusCompleted | null {
  const whole = Math.min(MAX_FOCUS_MINUTES, Math.floor(minutes));
  if (!Number.isFinite(whole) || whole < 1) {
    return null;
  }
  return {
    type: 'focus.session_completed',
    occurredAt: context.now,
    localDay: localDayOf(context.now, context.timeZone),
    dedupKey: null,
    payload: { v: 1, questId: questId as EntityId | null, minutes: whole },
  };
}
