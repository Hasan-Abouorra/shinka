import type { ApiClient } from './api';
import { createChangeSet, readUnsentChanges, type CrudReader, type RescueStore } from './changes';
import { wipeLocalData, type EraseReport, type WipeDeps } from './local-data';

/** Was das Warten auf den Upload braucht; PowerSync liefert genau das. */
export interface UploadQueue {
  getUploadQueueStats(): Promise<{ readonly count: number }>;
}

export interface WaitOptions {
  readonly timeoutMs?: number;
  readonly intervalMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

/**
 * Wartet, bis die Upload-Queue leer ist oder die Zeit um ist, und liefert, was übrig bleibt.
 * Hochladen selbst übernimmt PowerSync, solange das Gerät verbunden ist.
 */
export async function waitForUploads(queue: UploadQueue, options: WaitOptions = {}): Promise<number> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const intervalMs = options.intervalMs ?? 200;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;
  for (;;) {
    const { count } = await queue.getUploadQueueStats();
    if (count === 0 || now() >= deadline) {
      return count;
    }
    await sleep(intervalMs);
  }
}

export interface SignOutDeps extends WipeDeps {
  readonly reason: 'sign-out' | 'account-switch';
  /** Ohne Sitzung oder Gerät entfällt die Abmeldung beim Server. */
  readonly api: Pick<ApiClient, 'signOutDevice'> | null;
  readonly deviceId: string | null;
  /** Beendet die Sitzung beim Anmeldedienst, etwa Supabase; danach gilt das Refresh-Token nicht mehr. */
  readonly endProviderSession?: () => Promise<void>;
}

export interface SignOutReport {
  readonly serverSignedOut: boolean;
  readonly erase: EraseReport;
}

/**
 * Abmelden und Kontowechsel (ADR 0012, Punkte 3 und 4). Hochladen oder Sichern hat die Ansicht
 * vorher angeboten. Hier meldet sich das Gerät beim Server ab, damit er keine Löschvermerke mehr
 * dafür festhält (ADR 0015), und danach verschwinden alle lokalen Daten. Ohne Netz entfällt die
 * Abmeldung beim Server; das Gerät läuft dort nach 180 Tagen ab.
 */
export async function signOutAndWipe(deps: SignOutDeps): Promise<SignOutReport> {
  let serverSignedOut = false;
  if (deps.api !== null && deps.deviceId !== null) {
    try {
      await deps.api.signOutDevice(deps.deviceId);
      serverSignedOut = true;
    } catch {
      // Ohne Netz oder bei einem Fehler des Servers: lokal wird trotzdem gelöscht.
    }
  }
  if (deps.endProviderSession !== undefined) {
    try {
      // Erst nach der Abmeldung des Geräts: Dafür braucht die API noch ein gültiges Zugangstoken.
      await deps.endProviderSession();
    } catch {
      // Ohne Netz läuft das Refresh-Token beim Anmeldedienst ab; lokal verschwindet es gleich.
    }
  }
  return { serverSignedOut, erase: await wipeLocalData(deps.reason, deps) };
}

export interface RevokedDeps extends WipeDeps {
  readonly database: CrudReader;
  readonly userId: string;
  readonly deviceId: string;
  readonly rescue: RescueStore;
}

export interface RevokedReport {
  readonly rescued: number;
  readonly erase: EraseReport;
}

/**
 * Der Server hat das Gerät abgemeldet (`409`, ADR 0012 und 0015): Erst landet alles, was noch
 * nicht hochgeladen ist, im Rettungspaket, dann verschwinden die übrigen lokalen Daten samt
 * Geräte-ID und Sitzung. Nach der nächsten Anmeldung mit demselben Konto bietet die App das Paket
 * zum Übernehmen oder Sichern an.
 */
export async function rescueAndWipe(deps: RevokedDeps): Promise<RevokedReport> {
  const changes = await readUnsentChanges(deps.database);
  if (changes.length > 0) {
    const now = deps.now ?? (() => new Date());
    // Ein älteres Paket desselben Kontos, über das noch nicht entschieden ist, bleibt erhalten.
    const earlier = await deps.rescue.load();
    const kept = earlier !== null && earlier.userId === deps.userId ? earlier.changes : [];
    await deps.rescue.save(
      createChangeSet({ userId: deps.userId, deviceId: deps.deviceId, now: now() }, [...kept, ...changes]),
    );
  }
  return { rescued: changes.length, erase: await wipeLocalData('device-revoked', deps) };
}
