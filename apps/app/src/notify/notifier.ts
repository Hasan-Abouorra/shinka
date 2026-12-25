import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { atOfReminderId, type PlannedReminder, type WeeklyReview } from './plan';

/**
 * Lokale Benachrichtigungen auf iOS und Android (ADR 0035, Punkt 2) über `expo-notifications`. Die App plant
 * immer alles neu; Kennungen der Erinnerungen enthalten ihren Zeitpunkt, damit das Profil die nächste aus dem
 * System zurücklesen kann.
 */
export const notificationsAvailable = true;

const REMINDERS = 'reminders';
const WEEKLY = 'weekly-review';

let prepared: Promise<void> | null = null;
/**
 * Nach dem Abmelden plant nichts mehr, bis ein neues Konto die Planung wieder aufnimmt (ADR 0035, Punkt 7). Sonst
 * könnte ein Durchlauf, der beim Abmelden noch lief, Erinnerungen mit Titeln zurücklegen.
 */
let paused = false;

export function resume(): void {
  paused = false;
}

/** Kanäle und Verhalten im Vordergrund, einmal je Start. Auf gesperrtem Bildschirm kein Inhalt (Punkt 7). */
function prepare(): Promise<void> {
  prepared ??= (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(REMINDERS, {
        name: 'Erinnerungen an Quests',
        importance: Notifications.AndroidImportance.DEFAULT,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });
      await Notifications.setNotificationChannelAsync(WEEKLY, {
        name: 'Wochenreview',
        importance: Notifications.AndroidImportance.LOW,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });
    }
  })();
  return prepared;
}

export type Permission = 'granted' | 'denied' | 'undetermined';

/** Erlaubnis lesen und, wenn `ask`, einmal fragen (Punkt 6). */
export async function permission(ask: boolean): Promise<Permission> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !ask || !current.canAskAgain) {
    return current.granted ? 'granted' : current.canAskAgain ? 'undetermined' : 'denied';
  }
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted ? 'granted' : 'denied';
}

/** Ersetzt alle geplanten Benachrichtigungen der App durch den neuen Plan. */
export async function schedule(reminders: readonly PlannedReminder[], weekly: WeeklyReview | null): Promise<void> {
  if (paused) {
    return;
  }
  await prepare();
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const reminder of reminders) {
    if (paused) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return;
    }
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: { title: reminder.title, body: reminder.body, data: { questId: reminder.questId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(reminder.at), channelId: REMINDERS },
    });
  }
  if (weekly !== null && !paused) {
    await Notifications.scheduleNotificationAsync({
      identifier: weekly.id,
      content: { title: weekly.title, body: weekly.body, data: { tab: 'progress' } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: weekly.weekday,
        hour: weekly.hour,
        minute: weekly.minute,
        channelId: WEEKLY,
      },
    });
  }
}

/** Die früheste geplante Erinnerung, wie das System sie hält. */
export async function nextReminder(): Promise<{ readonly title: string; readonly at: string } | null> {
  const requests = await Notifications.getAllScheduledNotificationsAsync();
  let next: { title: string; at: string } | null = null;
  for (const request of requests) {
    const at = atOfReminderId(request.identifier);
    if (at !== null && (next === null || at < next.at)) {
      next = { title: request.content.title ?? '', at };
    }
  }
  return next;
}

/** Alles weg, geplant und angezeigt: beim Abmelden (Punkt 7). */
export async function cancelAll(): Promise<void> {
  paused = true;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}

/** Antippen öffnet die Quest oder Progress. */
export function onOpen(handler: (target: { readonly questId?: string; readonly tab?: string }) => void): () => void {
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as Record<string, unknown> | undefined;
    handler({
      questId: typeof data?.questId === 'string' ? data.questId : undefined,
      tab: typeof data?.tab === 'string' ? data.tab : undefined,
    });
  });
  return () => subscription.remove();
}
