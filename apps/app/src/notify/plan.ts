/**
 * Benachrichtigungen planen (Roadmap-Schritt 8, Teil 7; ADR 0035): Erinnerungen an Quests mit Uhrzeit, nie in der
 * Ruhezeit, und das Wochenreview. Rein und ohne React; das Planen beim System übernimmt `notifier.ts`.
 */
import { isTimeZone, localDayOf, zonedInstant } from '@shinka/core';
import { addDays } from '@shinka/lenses';
import { instantOf } from '../home/episode';

/** Schalter je Gerät (ADR 0035, Punkt 5), nicht synchronisiert. */
export interface NotifySettings {
  readonly reminders: boolean;
  readonly weekly: boolean;
  /** Timer auf dem Sperrbildschirm, bisher nur auf Android (Punkt 9). */
  readonly timer: boolean;
}

export const DEFAULT_NOTIFY_SETTINGS: NotifySettings = { reminders: true, weekly: true, timer: true };

/** Ruhezeit von 22 bis 7 Uhr (Punkt 3). */
export const QUIET_FROM = 22;
export const QUIET_UNTIL = 7;
/** So weit voraus und so viele Erinnerungen plant die App. */
export const REMINDER_DAYS = 14;
export const MAX_REMINDERS = 50;

export function notifySettingsOf(raw: string | null | undefined): NotifySettings {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<Record<keyof NotifySettings, unknown>> | null;
    if (value === null || typeof value !== 'object') {
      return DEFAULT_NOTIFY_SETTINGS;
    }
    return {
      reminders: typeof value.reminders === 'boolean' ? value.reminders : DEFAULT_NOTIFY_SETTINGS.reminders,
      weekly: typeof value.weekly === 'boolean' ? value.weekly : DEFAULT_NOTIFY_SETTINGS.weekly,
      timer: typeof value.timer === 'boolean' ? value.timer : DEFAULT_NOTIFY_SETTINGS.timer,
    };
  } catch {
    return DEFAULT_NOTIFY_SETTINGS;
  }
}

export interface ReminderQuest {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  /** Zeitpunkt eines Termins, wie die Datenbank ihn liefert; ganztägige Quests haben keinen. */
  readonly due_at: string | null;
}

export interface PlannedReminder {
  /** Kennung beim System; sie enthält den Zeitpunkt, damit die App ihn zurücklesen kann. */
  readonly id: string;
  readonly questId: string;
  readonly title: string;
  readonly body: string;
  /** ISO-Zeitpunkt, zu dem die Erinnerung kommt. */
  readonly at: string;
}

const CLOSED: ReadonlySet<string> = new Set(['done', 'archived']);

/** Uhrzeit HH:MM eines Zeitpunkts in einer Zone. */
export function clockOf(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('de-DE', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '00';
  return `${part('hour').padStart(2, '0')}:${part('minute').padStart(2, '0')}`;
}

export const REMINDER_PREFIX = 'quest:';

export function reminderId(questId: string, at: string): string {
  return `${REMINDER_PREFIX}${questId}:${Date.parse(at)}`;
}

/** Zeitpunkt aus einer Kennung der App, sonst `null`. */
export function atOfReminderId(id: string): string | null {
  if (!id.startsWith(REMINDER_PREFIX)) {
    return null;
  }
  const ms = Number(id.slice(id.lastIndexOf(':') + 1));
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

/**
 * Erinnerungen an Quests (ADR 0035, Punkt 3): offene Quests mit Uhrzeit in den nächsten 14 Tagen, höchstens 50, die
 * frühesten zuerst. Ein Zeitpunkt in der Ruhezeit rückt auf 7 Uhr, mit der eigentlichen Uhrzeit im Text.
 */
export function planReminders(quests: readonly ReminderQuest[], settings: NotifySettings, now: Date, timeZone: string): PlannedReminder[] {
  if (!settings.reminders || !isTimeZone(timeZone)) {
    return [];
  }
  const until = now.getTime() + REMINDER_DAYS * 86_400_000;
  const planned: PlannedReminder[] = [];
  for (const quest of quests) {
    const due = quest.due_at === null || CLOSED.has(quest.status) ? null : instantOf(quest.due_at);
    if (due === null) {
      continue;
    }
    const ms = Date.parse(due);
    if (ms <= now.getTime() || ms > until) {
      continue;
    }
    const clock = clockOf(due, timeZone);
    const hour = Number(clock.slice(0, 2));
    const day = localDayOf(due, timeZone);
    const quiet = hour >= QUIET_FROM || hour < QUIET_UNTIL;
    const morning = String(QUIET_UNTIL).padStart(2, '0') + ':00';
    const at = !quiet ? new Date(ms).toISOString() : zonedInstant(hour >= QUIET_FROM ? addDays(day, 1) : day, morning, timeZone);
    planned.push({
      id: reminderId(quest.id, at),
      questId: quest.id,
      title: quest.title,
      body: quiet ? `War um ${clock} fällig.` : 'Jetzt fällig.',
      at,
    });
  }
  return planned.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : 1)).slice(0, MAX_REMINDERS);
}

export interface WeeklyReview {
  readonly id: string;
  /** 1 ist Sonntag, wie beim System. */
  readonly weekday: number;
  readonly hour: number;
  readonly minute: number;
  readonly title: string;
  readonly body: string;
}

/** Wochenreview am Sonntag um 18 Uhr (Punkt 4): ohne Zahlen und ohne Druck. */
export function weeklyReview(settings: NotifySettings): WeeklyReview | null {
  return settings.weekly
    ? { id: 'weekly-review', weekday: 1, hour: 18, minute: 0, title: 'Deine Woche', body: 'Schau in Progress, wie sie lief.' }
    : null;
}

/** „Nächste Erinnerung: „Lesen“, heute 14:30“ für das Profil. */
export function nextReminderLine(next: { readonly title: string; readonly at: string } | null, now: Date, timeZone: string): string {
  if (next === null) {
    return 'Keine Erinnerung geplant.';
  }
  const today = localDayOf(now.toISOString(), timeZone);
  const day = localDayOf(next.at, timeZone);
  const [, month, date] = day.split('-');
  const when = day === today ? 'heute' : day === addDays(today, 1) ? 'morgen' : `am ${date}.${month}.`;
  return `Nächste Erinnerung: „${next.title}“, ${when} ${clockOf(next.at, timeZone)}`;
}
