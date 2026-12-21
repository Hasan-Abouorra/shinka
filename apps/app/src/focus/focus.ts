/**
 * Fokus-Session als reine Rechnung (ADR 0023). Wie die Satzpause speichert sie ihr Ende als Zeitpunkt;
 * pausiert speichert sie die Restzeit. So stimmt sie ohne Netz und nach einer Zeit im Hintergrund.
 */

export interface FocusSession {
  readonly questId: string;
  readonly title: string;
  readonly totalSeconds: number;
  /** Ende in Millisekunden seit 1970, solange sie läuft; `null`, solange sie pausiert. */
  readonly endsAt: number | null;
  /**
   * Restzeit in Millisekunden zu Beginn des laufenden Abschnitts: beim Start die ganze Dauer, beim
   * Pausieren die Restzeit, die nach „Weiter“ wieder läuft.
   */
  readonly pausedRemaining: number;
}

export function startFocus(questId: string, title: string, minutes: number, now: number): FocusSession {
  const totalSeconds = Math.round(minutes * 60);
  return { questId, title, totalSeconds, endsAt: now + totalSeconds * 1000, pausedRemaining: totalSeconds * 1000 };
}

/**
 * Restzeit. Mehr als zu Beginn des Abschnitts kann es nicht sein; so zeigt die Uhr auch mit der Zeit
 * des letzten Ticks vor dem Start oder vor „Weiter“ nichts Falsches, etwa 25:18 statt 25:00.
 */
export function remainingMs(session: FocusSession, now: number): number {
  return session.endsAt === null ? session.pausedRemaining : Math.min(session.pausedRemaining, Math.max(0, session.endsAt - now));
}

export function isRunning(session: FocusSession): boolean {
  return session.endsAt !== null;
}

export function pauseFocus(session: FocusSession, now: number): FocusSession {
  return session.endsAt === null ? session : { ...session, endsAt: null, pausedRemaining: remainingMs(session, now) };
}

export function resumeFocus(session: FocusSession, now: number): FocusSession {
  return session.endsAt !== null ? session : { ...session, endsAt: now + session.pausedRemaining };
}

/** Ob die Zeit abgelaufen ist; eine pausierte Session läuft nicht ab. */
export function isFocusOver(session: FocusSession, now: number): boolean {
  return session.endsAt !== null && now >= session.endsAt;
}

/** Gelaufene ganze Minuten; Pausen zählen nicht mit. */
export function elapsedMinutes(session: FocusSession, now: number): number {
  return Math.floor((session.totalSeconds * 1000 - remainingMs(session, now)) / 60_000);
}

/** Anteil der verbleibenden Zeit von 0 bis 1 für Ring oder Balken. */
export function focusShare(session: FocusSession, now: number): number {
  return session.totalSeconds <= 0 ? 0 : Math.min(1, Math.max(0, remainingMs(session, now) / (session.totalSeconds * 1000)));
}
