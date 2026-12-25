import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { AccountDeletion, ApiProblem, ChangeSet } from '@shinka/sync';
import { focusStore } from '../focus/focus-store';
import { restStore } from '../lenses/fitness/rest-store';
import { syncConfig, type SyncConfig } from '../sync/config';
import { restartToFinishWipe } from '../sync/restart';
import { SyncClient, prepareStart, type Session } from '../sync/sync-client';
import { changes, messageOf } from './text';

/**
 * `unconfigured`: Adressen von API und PowerSync fehlen. `starting`: Aufräumen beim Start (ADR 0012).
 * `opening`: Die lokale Datenbank des Kontos öffnet sich. `failed`: Sie ließ sich nicht öffnen.
 */
export type AccountPhase = 'unconfigured' | 'starting' | 'signed-out' | 'opening' | 'failed' | 'ready';

export interface Account {
  readonly config: SyncConfig | null;
  readonly phase: AccountPhase;
  readonly session: Session | null;
  /** Genau ein Client je App: Testansicht und Screens teilen sich Datenbank und Verbindung. */
  readonly client: SyncClient | null;
  /** Hinweis für die Anmeldung, etwa nach dem Abmelden. */
  readonly notice: string | null;
  readonly failure: string | null;
  /** Vom Server abgelehnte Operationen seit dem Öffnen. */
  readonly rejected: number;
  /** Gerettete Änderungen derselben Person, nach dem ersten vollständigen Abgleich (ADR 0019). */
  readonly rescued: ChangeSet | null;
  readonly clearRescued: () => void;
  readonly signedIn: (session: Session) => void;
  /** Nach dem Abmelden; `incomplete`, wenn lokal etwas zurückblieb. */
  readonly signedOut: (message: string | null, incomplete: boolean) => void;
  /** Nach der Kontolöschung beim Server: lokale Daten löschen und zur Anmeldung (ADR 0031, Punkt 9). */
  readonly deleted: (outcome: AccountDeletion) => Promise<void>;
}

/** Plattform dieses Geräts für die Tabelle `devices`; was weder iOS noch Android ist, läuft im Browser. */
function devicePlatform(): 'ios' | 'android' | 'web' {
  return Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
}

const AccountContext = createContext<Account | null>(null);

export function useAccount(): Account {
  const account = useContext(AccountContext);
  if (account === null) {
    throw new Error('useAccount braucht den AccountProvider aus app/_layout.tsx');
  }
  return account;
}

/**
 * Sitzung und Sync-Client der App (Schritt 4, ADR 0020). Vorher lag das allein in der Sync-Testansicht;
 * jetzt öffnet der Provider die Datenbank einmal für alle Screens. Probleme mit Konto oder Gerät
 * beenden die Sitzung wie bisher genau einmal (ADR 0012, 0019).
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const config = useMemo(() => syncConfig(), []);
  const [started, setStarted] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [client, setClient] = useState<SyncClient | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const [rejected, setRejected] = useState(0);
  const [rescued, setRescued] = useState<ChangeSet | null>(null);

  useEffect(() => {
    if (config === null) {
      return undefined;
    }
    let active = true;
    // Vor allem anderen: abgebrochenes Löschen fortsetzen, fremde lokale Daten entfernen (ADR 0012).
    prepareStart().then(
      (start) => {
        if (active) {
          setSession(start.session);
          setNotice(start.notice);
          setStarted(true);
        }
      },
      (thrown: unknown) => {
        if (active) {
          setNotice(`Lokale Daten ließen sich nicht aufräumen: ${messageOf(thrown)}`);
          setStarted(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [config]);

  // Öffnet die Datenbank des Kontos, auf iOS und Android mit dem Schlüssel aus dem Schlüsselbund.
  useEffect(() => {
    if (config === null || session === null) {
      return undefined;
    }
    let active = true;
    let opened: SyncClient | null = null;
    SyncClient.open(config, session, {
      onProblem: (next) => {
        if (active) {
          setProblem(next);
        }
      },
      onRejected: (results) => {
        if (active) {
          setRejected((count) => count + results.length);
        }
      },
    }).then(
      (next) => {
        if (!active) {
          void next.close();
          return;
        }
        opened = next;
        setClient(next);
        void next.connect();
      },
      (thrown: unknown) => {
        if (active) {
          setFailure(`Die lokale Datenbank ließ sich nicht öffnen: ${messageOf(thrown)}`);
        }
      },
    );
    return () => {
      active = false;
      setClient(null);
      void opened?.close();
    };
  }, [config, session]);

  // Zustand der vorigen Sitzung gehört nicht zur nächsten.
  const resetSessionState = useCallback(() => {
    setFailure(null);
    setProblem(null);
    setRejected(0);
    setRescued(null);
  }, []);

  const signedOut = useCallback(
    (message: string | null, incomplete: boolean) => {
      // Laufende Timer gehören zum Konto (ADR 0012); sonst liefen sie, auch auf dem Sperrbildschirm, ins nächste Konto.
      focusStore.discard();
      restStore.skip();
      // Bleibt im Browser etwas zurück, beendet ein Neuladen das Löschen (restart.web.ts).
      if (incomplete && restartToFinishWipe(message)) {
        return;
      }
      setNotice(incomplete ? 'Einige lokale Daten ließen sich nicht löschen; die App versucht es beim nächsten Start erneut.' : message);
      resetSessionState();
      setSession(null);
    },
    [resetSessionState],
  );

  const signedIn = useCallback(
    (next: Session) => {
      setNotice(null);
      resetSessionState();
      setSession(next);
    },
    [resetSessionState],
  );

  // Ein Problem mit Konto oder Gerät beendet die Sitzung genau einmal, auch wenn es öfter gemeldet wird.
  const ending = useRef<SyncClient | null>(null);
  useEffect(() => {
    if (problem === null || client === null || ending.current === client) {
      return;
    }
    if (problem.endsSession) {
      ending.current = client;
      void client
        .signOut()
        .then((report) =>
          signedOut('Das Konto ist gesperrt oder gelöscht; die lokalen Daten sind entfernt.', report.erase.failed.length > 0),
        );
    } else if (problem.kind === 'device-revoked') {
      ending.current = client;
      void client.rescueAfterRevocation().then(
        ({ rescued: count, erase }) =>
          signedOut(
            count === 0
              ? 'Dieses Gerät wurde beim Server abgemeldet. Die lokalen Daten sind entfernt; melde dich erneut an.'
              : `Dieses Gerät wurde beim Server abgemeldet. ${changes(count)} vor dem Hochladen gesichert; melde dich mit demselben Konto wieder an, um sie zu übernehmen.`,
            erase.failed.length > 0,
          ),
        // Ließ sich nichts sichern, bleibt alles, wie es ist; ein Neuladen würde nur dasselbe wiederholen.
        (thrown: unknown) => signedOut(`Dieses Gerät wurde beim Server abgemeldet: ${messageOf(thrown)}`, false),
      );
    }
  }, [problem, client, signedOut]);

  // Nach der Kontolöschung wie bei einem Problem, das die Sitzung beendet: genau einmal je Client.
  const deleted = useCallback(
    async (outcome: AccountDeletion) => {
      if (client === null || ending.current === client) {
        return;
      }
      ending.current = client;
      const report = await client.wipeAfterDeletion();
      signedOut(
        outcome === 'deleted'
          ? 'Dein Konto und alle Daten sind gelöscht.'
          : 'Dein Konto ist gesperrt. Die Löschung schließt der Server ab.',
        report.erase.failed.length > 0,
      );
    },
    [client, signedOut],
  );

  // Jedes Gerät legt seine Zeile in `devices` an, damit die Geräteliste sagt, was es ist (ADR 0031, Punkt 3).
  useEffect(() => {
    if (client !== null) {
      client.registerDevice(devicePlatform()).catch(() => {});
    }
  }, [client]);

  // Gerettete Änderungen bietet die App erst nach dem ersten vollständigen Abgleich an.
  useEffect(() => {
    if (client === null) {
      return undefined;
    }
    let active = true;
    client.database
      .waitForFirstSync()
      .then(() => client.rescuedChanges())
      .then((set) => {
        if (active) {
          setRescued(set);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [client]);

  const clearRescued = useCallback(() => setRescued(null), []);

  const phase: AccountPhase =
    config === null
      ? 'unconfigured'
      : !started
        ? 'starting'
        : session === null
          ? 'signed-out'
          : failure !== null
            ? 'failed'
            : client === null
              ? 'opening'
              : 'ready';

  const value = useMemo<Account>(
    () => ({ config, phase, session, client, notice, failure, rejected, rescued, clearRescued, signedIn, signedOut, deleted }),
    [config, phase, session, client, notice, failure, rejected, rescued, clearRescued, signedIn, signedOut, deleted],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
