import { LOCAL_DATA, mustWipeBeforeOpening, wipePlan, type LocalData, type WipeReason } from '@shinka/core';

/**
 * Kleine Werte, die das Gerät über einen Neustart behält: im Web im localStorage, auf iOS und
 * Android im Schlüsselbund bzw. Keystore.
 */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Namen der kleinen Werte. Jeder gehört zu einem Eintrag in `LOCAL_DATA` oder zum Löschen selbst. */
export const STORAGE_KEYS = {
  /** `device-id` */
  deviceId: 'shinka.device-id',
  /** `auth-session`: Sitzung der App mit eigener Nutzer-ID */
  authSession: 'shinka.auth-session',
  /** `auth-session`: Sitzung beim Anmeldedienst (Supabase), samt Refresh-Token */
  authProvider: 'shinka.auth-provider',
  /** Konto, dem die lokale Datenbank gehört; verschwindet mit `database`. */
  localOwner: 'shinka.local-owner',
  /** `rescue-bundle` */
  rescueBundle: 'shinka.rescue-bundle',
  /** Vermerk, dass ein Löschen läuft; bleibt, bis alles weg ist. */
  wipePending: 'shinka.wipe-pending',
  /** `app-cache`: die Welt des Profils für den Start der App (ADR 0030); verschwindet beim Abmelden. */
  world: 'shinka.world',
  /** `app-cache`: die Schalter der Benachrichtigungen dieses Geräts (ADR 0035); verschwinden beim Abmelden. */
  notifications: 'shinka.notifications',
} as const;

/** Lokale Datenbank eines Kontos; ein Name je Konto, damit Daten zweier Konten nie zusammenkommen. */
export function databaseFileName(userId: string): string {
  return `shinka-${userId}.sqlite`;
}

export function isDatabaseFileName(name: string): boolean {
  return name.startsWith('shinka-') && name.endsWith('.sqlite');
}

/**
 * Je Eintrag in `LOCAL_DATA` eine Funktion, die ihn entfernt (ADR 0012). Ein zweiter Aufruf
 * findet nichts mehr und ändert nichts.
 */
export type LocalDataAdapters = Readonly<Record<LocalData, () => Promise<void>>>;

export interface EraseReport {
  readonly erased: readonly LocalData[];
  readonly failed: readonly LocalData[];
}

/**
 * Entfernt die genannten Einträge in der Reihenfolge von `LOCAL_DATA`: erst die Verbindung, dann
 * den Schlüssel, damit die Datenbank sofort unlesbar ist. Scheitert ein Eintrag, geht es mit den
 * übrigen weiter, damit möglichst wenig zurückbleibt.
 */
export async function eraseLocalData(items: readonly LocalData[], adapters: LocalDataAdapters): Promise<EraseReport> {
  const erased: LocalData[] = [];
  const failed: LocalData[] = [];
  for (const item of LOCAL_DATA) {
    if (!items.includes(item)) {
      continue;
    }
    try {
      await adapters[item]();
      erased.push(item);
    } catch {
      failed.push(item);
    }
  }
  return { erased, failed };
}

export interface WipeDeps {
  readonly adapters: LocalDataAdapters;
  readonly store: KeyValueStore;
  readonly now?: () => Date;
}

interface WipeMarker {
  readonly reason: WipeReason;
  readonly startedAt: string;
}

const REASONS: readonly WipeReason[] = ['sign-out', 'account-switch', 'device-revoked'];

/**
 * Löscht die lokalen Daten aus einem Grund (ADR 0012, Punkt 3). Vorher entsteht ein Vermerk, der
 * erst verschwindet, wenn nichts mehr fehlt. Bricht die App dazwischen ab, setzt
 * `resumePendingWipe` beim nächsten Start fort.
 */
export async function wipeLocalData(reason: WipeReason, deps: WipeDeps): Promise<EraseReport> {
  const now = deps.now ?? (() => new Date());
  const marker: WipeMarker = { reason, startedAt: now().toISOString() };
  await deps.store.set(STORAGE_KEYS.wipePending, JSON.stringify(marker));
  const report = await eraseLocalData(wipePlan(reason, 0).erase, deps.adapters);
  if (report.failed.length === 0) {
    await deps.store.remove(STORAGE_KEYS.wipePending);
  }
  return report;
}

/**
 * Setzt ein abgebrochenes Löschen fort, bevor die App etwas öffnet. Ist der Vermerk unlesbar, gilt
 * der Grund, der ein Rettungspaket behält: lieber ein Paket zu viel als verlorene Änderungen.
 */
export async function resumePendingWipe(
  deps: WipeDeps,
): Promise<{ readonly reason: WipeReason; readonly erase: EraseReport } | null> {
  const text = await deps.store.get(STORAGE_KEYS.wipePending);
  if (text === null) {
    return null;
  }
  const reason = reasonOf(text) ?? 'device-revoked';
  return { reason, erase: await wipeLocalData(reason, deps) };
}

function reasonOf(text: string): WipeReason | null {
  try {
    const { reason } = JSON.parse(text) as Partial<WipeMarker>;
    return REASONS.find((known) => known === reason) ?? null;
  } catch {
    return null;
  }
}

/**
 * Vor dem Öffnen der Datenbank für ein Konto (ADR 0012, Punkt 5): Gehören die lokalen Daten
 * einem anderen Konto, etwa nach einem abgebrochenen Kontowechsel, verschwindet alles bis auf die
 * neue Sitzung. Ein Rettungspaket eines anderen Kontos verschwindet ebenfalls, ohne angeboten zu
 * werden: Ein abgemeldetes Gerät kann verloren gegangen sein.
 */
/** Was die Prüfung vor dem Öffnen vom Rettungspaket wissen muss: wem es gehört. */
export interface RescueOwner {
  load(): Promise<{ readonly userId: string } | null>;
}

export async function claimLocalData(
  userId: string,
  deps: WipeDeps & { readonly rescue: RescueOwner },
): Promise<{ readonly wiped: boolean }> {
  const owner = await deps.store.get(STORAGE_KEYS.localOwner);
  let wiped = false;
  if (mustWipeBeforeOpening(owner, userId)) {
    const report = await eraseLocalData(
      LOCAL_DATA.filter((item) => item !== 'auth-session'),
      deps.adapters,
    );
    if (report.failed.length > 0) {
      throw new Error(`Lokale Daten eines anderen Kontos ließen sich nicht entfernen: ${report.failed.join(', ')}`);
    }
    wiped = true;
  }
  const bundle = await deps.rescue.load();
  if (bundle !== null && bundle.userId !== userId) {
    await deps.adapters['rescue-bundle']();
  }
  await deps.store.set(STORAGE_KEYS.localOwner, userId);
  return { wiped };
}
