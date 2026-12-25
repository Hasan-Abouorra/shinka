import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useProfile } from '../account/profile';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { useNow } from '../ui/now';
import { notificationsAvailable, onOpen, permission, resume, schedule } from './notifier';
import { planReminders, weeklyReview, type ReminderQuest } from './plan';
import { useNotifySettings } from './settings';

const QUESTS_WITH_TIME = 'SELECT id, title, status, due_at FROM quests WHERE due_at IS NOT NULL';

/** Alle 15 Minuten neu, damit vergangene Erinnerungen herausfallen und neue in den 14 Tagen nachrücken. */
const REPLAN_MS = 15 * 60_000;

/**
 * Plant die Benachrichtigungen (ADR 0035, Punkt 6): beim Start, wenn sich Quests mit Uhrzeit oder die Schalter
 * ändern, und regelmäßig. Durchläufe reihen sich; ohne Erlaubnis plant die App nichts.
 */
export function NotificationScheduler({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const settings = useNotifySettings();
  const quests = useRows<ReminderQuest>(client.database, QUESTS_WITH_TIME);
  const tick = useNow(REPLAN_MS);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  // Ein angemeldetes Konto plant wieder; nach dem Abmelden hielt `cancelAll` alles an.
  useEffect(() => {
    resume();
  }, [client]);

  useEffect(() => {
    if (!notificationsAvailable) {
      return;
    }
    const now = new Date();
    const reminders = planReminders(quests, settings, now, profile.timeZone);
    const weekly = weeklyReview(settings);
    chain.current = chain.current
      .then(async () => {
        const wanted = reminders.length > 0 || weekly !== null;
        if ((await permission(wanted)) !== 'granted') {
          return;
        }
        await schedule(reminders, weekly);
      })
      // Scheitert das Planen, etwa nach dem Abmelden, versucht es der nächste Durchlauf; Inhalte gehören nicht ins Log.
      .catch(() => undefined);
  }, [quests, settings, profile.timeZone, tick]);

  useEffect(
    () =>
      onOpen((target) => {
        if (target.questId !== undefined) {
          router.push({ pathname: '/quest/[id]', params: { id: target.questId } });
        } else if (target.tab === 'progress') {
          router.push('/progress');
        }
      }),
    [],
  );

  return null;
}
