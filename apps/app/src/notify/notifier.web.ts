import type { PlannedReminder, WeeklyReview } from './plan';

/** Im Browser gibt es keine Benachrichtigungen (ADR 0035, Punkt 2); das Profil sagt das. */
export const notificationsAvailable = false;

export type Permission = 'granted' | 'denied' | 'undetermined';

export async function permission(_ask: boolean): Promise<Permission> {
  return 'denied';
}

export async function schedule(_reminders: readonly PlannedReminder[], _weekly: WeeklyReview | null): Promise<void> {}

export async function nextReminder(): Promise<{ readonly title: string; readonly at: string } | null> {
  return null;
}

export async function cancelAll(): Promise<void> {}

export function resume(): void {}

export function onOpen(_handler: (target: { readonly questId?: string; readonly tab?: string }) => void): () => void {
  return () => {};
}
