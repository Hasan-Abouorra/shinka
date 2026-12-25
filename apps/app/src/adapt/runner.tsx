import { useEffect, useRef, useState } from 'react';
import { useProfile } from '../account/profile';
import { useToday } from '../quests/today';
import type { SyncClient } from '../sync/sync-client';
import { runAdaptations } from './store';

/**
 * Lässt die Regeln laufen (ADR 0033, Punkt 6): erst nach dem ersten Abgleich, damit ein neues Gerät nicht
 * mit halben Daten rechnet, dann beim Start, an jedem neuen Tag und nach einem Wechsel der Einstellung.
 * Durchläufe reihen sich hintereinander; jeder liest frisch aus der lokalen Datenbank.
 */
export function AdaptationRunner({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const [synced, setSynced] = useState(false);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    const controller = new AbortController();
    client.database.waitForFirstSync(controller.signal).then(
      () => {
        if (!controller.signal.aborted) {
          setSynced(true);
        }
      },
      // Abgebrochen beim Abmelden; dann gibt es nichts zu tun.
      () => {},
    );
    return () => controller.abort();
  }, [client]);

  const mode = profile.adaptationMode;
  const timeZone = profile.timeZone;
  useEffect(() => {
    if (!synced || mode === 'off') {
      return;
    }
    const context = { userId: client.session.userId, today, timeZone, now: new Date().toISOString() };
    // Ein Fehler, etwa nach dem Abmelden mit geschlossener Datenbank, darf die App nicht stören; der nächste Tag
    // versucht es wieder. Inhalte gehören nicht ins Log (ADR 0012).
    chain.current = chain.current.then(() => runAdaptations(client, context)).catch(() => undefined);
  }, [client, synced, today, timeZone, mode]);

  return null;
}
