/**
 * Timer auf dem Sperrbildschirm (ADR 0035, Punkt 9) als reine Rechnung: die laufende Pause zwischen Sätzen und die
 * Fokus-Session als dauerhafte Benachrichtigung mit Restzeit. Ohne Titel von Quests oder Übungen, weil jeder den
 * Sperrbildschirm sehen kann. Die Restzeit springt in Schritten, das Ende als Uhrzeit stimmt immer.
 */
import { isTimeZone } from '@shinka/core';
import { remainingMs, type FocusSession } from '../focus/focus';
import type { RestTimer } from '../lenses/fitness/rest';
import { clockOf } from '../notify/plan';

export type LockTimerKind = 'rest' | 'focus';

export interface LockTimer {
  /** Kennung der Benachrichtigung; je Art höchstens eine. */
  readonly id: LockTimerKind;
  readonly questId: string;
  readonly title: string;
  readonly line: string;
  /** Verbleibender Anteil von 0 bis 1 für den Balken. */
  readonly share: number;
  /** Ende in Millisekunden seit 1970; pausiert `null`. Bis dahin hält das System die Benachrichtigung. */
  readonly endsAt: number | null;
  /** Wann sich der Text das nächste Mal ändert; `null`, wenn er stehen bleibt. */
  readonly refreshAt: number | null;
}

/** Die Pause zählt in Schritten von 5 Sekunden herunter, die Fokus-Session in Minuten. */
export const REST_STEP_SECONDS = 5;

/** Ohne gültige Zone des Profils in UTC, damit der Timer nicht an einer Einstellung scheitert. */
function untilClock(endsAt: number, timeZone: string): string {
  return clockOf(new Date(endsAt).toISOString(), isTimeZone(timeZone) ? timeZone : 'UTC');
}

function rounded(share: number): number {
  return Math.round(Math.min(1, Math.max(0, share)) * 100) / 100;
}

/**
 * „noch 1:25 · bis 14:32“. Die Restzeit ist auf 5 Sekunden aufgerundet, wie die Pause in der Lens aufrundet; genau
 * wenn sie auf die nächste Stufe fällt, kommt der neue Text.
 */
export function restLockTimer(timer: RestTimer, now: number, timeZone: string): LockTimer | null {
  const left = timer.endsAt - now;
  if (left <= 0) {
    return null;
  }
  const shown = Math.ceil(left / 1000 / REST_STEP_SECONDS) * REST_STEP_SECONDS;
  const clock = `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, '0')}`;
  return {
    id: 'rest',
    questId: timer.questId,
    title: 'Pause',
    line: `noch ${clock} · bis ${untilClock(timer.endsAt, timeZone)}`,
    share: timer.totalSeconds > 0 ? rounded(shown / timer.totalSeconds) : 0,
    endsAt: timer.endsAt,
    refreshAt: timer.endsAt - (shown - REST_STEP_SECONDS) * 1000,
  };
}

/** „noch 23 Min. · bis 15:10“; pausiert „noch 12 Min.“ ohne Ende. */
export function focusLockTimer(session: FocusSession, now: number, timeZone: string): LockTimer | null {
  const left = remainingMs(session, now);
  if (left <= 0) {
    return null;
  }
  const minutes = Math.ceil(left / 60_000);
  const share = session.totalSeconds > 0 ? rounded(left / (session.totalSeconds * 1000)) : 0;
  if (session.endsAt === null) {
    return { id: 'focus', questId: session.questId, title: 'Fokus pausiert', line: `noch ${minutes} Min.`, share, endsAt: null, refreshAt: null };
  }
  return {
    id: 'focus',
    questId: session.questId,
    title: 'Fokus',
    line: `noch ${minutes} Min. · bis ${untilClock(session.endsAt, timeZone)}`,
    share,
    endsAt: session.endsAt,
    refreshAt: session.endsAt - (minutes - 1) * 60_000,
  };
}

/** Was auf den Sperrbildschirm gehört; mit ausgeschaltetem Schalter nichts. */
export function lockTimers(
  focus: FocusSession | null,
  rest: RestTimer | null,
  enabled: boolean,
  now: number,
  timeZone: string,
): LockTimer[] {
  if (!enabled) {
    return [];
  }
  return [rest === null ? null : restLockTimer(rest, now, timeZone), focus === null ? null : focusLockTimer(focus, now, timeZone)].filter(
    (timer): timer is LockTimer => timer !== null,
  );
}

/** Der früheste Zeitpunkt, zu dem sich ein Text ändert. */
export function nextRefresh(timers: readonly LockTimer[]): number | null {
  const times = timers.map((timer) => timer.refreshAt).filter((at): at is number => at !== null);
  return times.length === 0 ? null : Math.min(...times);
}
