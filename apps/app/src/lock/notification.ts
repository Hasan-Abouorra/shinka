import type { LockTimer } from './timer';

/**
 * Den Timer auf dem Sperrbildschirm gibt es bisher nur auf Android (ADR 0035, Punkt 9); `notification.android.ts`
 * zeigt ihn. Auf iOS und im Browser ohne Wirkung: Live Activities warten auf ein Konto bei Apple.
 */
export const lockTimersAvailable = false;

export async function syncLockTimers(_timers: readonly LockTimer[]): Promise<void> {}

export async function cancelLockTimers(): Promise<void> {}

export function resumeLockTimers(): void {}
