/**
 * Pausentimer der Fitness-Lens als reine Rechnung (ADR 0022). Die Pause speichert ihr Ende als
 * Zeitpunkt statt einer Restzeit, die jede Sekunde sinkt. So stimmt sie ohne Netz und auch dann,
 * wenn das Telefon gesperrt war oder die App im Hintergrund nicht gerechnet hat.
 */

export interface RestTimer {
  readonly questId: string;
  /** Ende der Pause in Millisekunden seit 1970. */
  readonly endsAt: number;
  /** Ganze Länge in Sekunden, mit allen Verlängerungen; Grundlage des Fortschrittsbalkens. */
  readonly totalSeconds: number;
  /** Was danach kommt, etwa „Bankdrücken, Satz 3“; leer, wenn nichts mehr geplant ist. */
  readonly next: string;
}

/** Um so viel verlängert „+15 s“ die Pause. */
export const EXTEND_SECONDS = 15;

/** Neue Pause; ohne Länge gibt es keine. */
export function startRest(questId: string, seconds: number, next: string, now: number): RestTimer | null {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const whole = Math.round(seconds);
  return { questId, endsAt: now + whole * 1000, totalSeconds: whole, next };
}

/** Verlängert eine Pause; war sie schon abgelaufen, läuft sie ab jetzt um die Verlängerung weiter. */
export function extendRest(timer: RestTimer, seconds: number, now: number): RestTimer {
  return { ...timer, endsAt: Math.max(timer.endsAt, now) + seconds * 1000, totalSeconds: timer.totalSeconds + seconds };
}

/** Verbleibende ganze Sekunden, aufgerundet: 0,2 s Rest zeigen noch „0:01“. */
export function remainingSeconds(timer: RestTimer, now: number): number {
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

export function isOver(timer: RestTimer, now: number): boolean {
  return now >= timer.endsAt;
}

/** Anteil der verbleibenden Pause von 0 bis 1 für den Balken. */
export function restShare(timer: RestTimer, now: number): number {
  if (timer.totalSeconds <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (timer.endsAt - now) / (timer.totalSeconds * 1000)));
}

/** „1:05“ für 65 Sekunden; ab einer Stunde „1:00:05“. */
export function clockOf(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
