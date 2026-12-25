import { useEffect, useRef, useState } from 'react';
import { useProfile } from '../account/profile';
import { useFocus } from '../focus/focus-store';
import { useRest } from '../lenses/fitness/rest-store';
import { permission } from '../notify/notifier';
import { useNotifySettings } from '../notify/settings';
import type { SyncClient } from '../sync/sync-client';
import { lockTimersAvailable, resumeLockTimers, syncLockTimers } from './notification';
import { lockTimers, nextRefresh } from './timer';

/**
 * Zeigt Pause und Fokus-Session auf dem Sperrbildschirm (ADR 0035, Punkt 9), solange ein Konto angemeldet und der
 * Schalter an ist. Neu, wenn ein Timer beginnt, sich ändert oder endet, und immer dann, wenn sich die angezeigte
 * Restzeit ändert. Durchläufe reihen sich, damit ein Ende nie vor dem letzten Stand ankommt.
 */
export function LockTimerUpdater({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const settings = useNotifySettings();
  const focus = useFocus();
  const rest = useRest();
  const [tick, setTick] = useState(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const asked = useRef(false);

  // Ein angemeldetes Konto zeigt wieder Timer; nach dem Abmelden hielt `cancelLockTimers` alles an.
  useEffect(() => {
    resumeLockTimers();
  }, [client]);

  useEffect(() => {
    if (!lockTimersAvailable) {
      return undefined;
    }
    const timers = lockTimers(focus.session, rest.timer, settings.timer, Date.now(), profile.timeZone);
    chain.current = chain.current
      .then(async () => {
        // Die Erlaubnis fragt die App beim ersten Timer, wenn sie noch nicht gefragt hat (Punkt 6).
        if (timers.length > 0 && !asked.current) {
          asked.current = true;
          await permission(true);
        }
        await syncLockTimers(timers);
      })
      // Ohne Erlaubnis bleibt der Sperrbildschirm leer; Inhalte gehören nicht ins Log.
      .catch(() => undefined);
    const next = nextRefresh(timers);
    if (next === null) {
      return undefined;
    }
    const handle = setTimeout(() => setTick((value) => value + 1), Math.max(0, next - Date.now()) + 50);
    return () => clearTimeout(handle);
  }, [focus.session, rest.timer, settings.timer, profile.timeZone, tick]);

  // Verlässt die App den angemeldeten Bereich, verschwinden die Timer.
  useEffect(
    () => () => {
      chain.current = chain.current.then(() => syncLockTimers([])).catch(() => undefined);
    },
    [],
  );

  return null;
}
