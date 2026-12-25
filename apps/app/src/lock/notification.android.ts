import * as Notifications from 'expo-notifications';
import { lockTimerNotification } from './timer-layout';
import type { LockTimer, LockTimerKind } from './timer';

/**
 * Timer auf dem Sperrbildschirm für Android (ADR 0035, Punkt 9): je Art eine dauerhafte Benachrichtigung aus
 * `expo-widgets`, die sich nicht wegwischen lässt. Läuft der Timer, nennt sie ihr Ende; das System entfernt sie dann
 * auch, wenn die App gerade nicht rechnet. Der Kanal ist leise und darf auf dem Sperrbildschirm alles zeigen, weil
 * der Text keine Titel enthält.
 */
export const lockTimersAvailable = true;

const CHANNEL = 'lock-timer';
const KINDS: readonly LockTimerKind[] = ['rest', 'focus'];

let channel: Promise<void> | null = null;
/** Nach dem Abmelden zeigt nichts mehr einen Timer, bis ein Konto die App wieder nutzt (ADR 0035, Punkt 7). */
let paused = false;

function prepare(): Promise<void> {
  channel ??= Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Timer auf dem Sperrbildschirm',
    importance: Notifications.AndroidImportance.LOW,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    showBadge: false,
    enableVibrate: false,
    sound: null,
  }).then(
    () => undefined,
    (error: unknown) => {
      channel = null;
      throw error;
    },
  );
  return channel;
}

/** Zeigt genau die gewünschten Timer: neue und geänderte neu, die übrigen weg. */
export async function syncLockTimers(timers: readonly LockTimer[]): Promise<void> {
  for (const kind of KINDS) {
    const timer = paused ? undefined : timers.find((candidate) => candidate.id === kind);
    if (timer === undefined) {
      await (await lockTimerNotification.get(kind))?.cancel();
      continue;
    }
    await prepare();
    await lockTimerNotification.post(
      { title: timer.title, line: timer.line, share: timer.share },
      {
        id: kind,
        channelId: CHANNEL,
        title: timer.title,
        text: timer.line,
        ongoing: true,
        url: `shinka://quest/${timer.questId}`,
        ...(timer.endsAt === null ? {} : { timeoutAfter: Math.max(1_000, timer.endsAt - Date.now()) }),
      },
    );
  }
}

/** Beim Abmelden: alle Timer weg, auch solche, die gerade gezeichnet werden. */
export async function cancelLockTimers(): Promise<void> {
  paused = true;
  await lockTimerNotification.cancelAll();
}

export function resumeLockTimers(): void {
  paused = false;
}
