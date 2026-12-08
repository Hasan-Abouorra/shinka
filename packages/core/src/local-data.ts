/**
 * Lokale Daten auf dem Gerät und ihr Lebenszyklus (E10, ADR 0012).
 *
 * - iOS und Android verschlüsseln die lokale Datenbank (SQLCipher über `@powersync/op-sqlite`).
 *   Der Schlüssel entsteht zufällig auf dem Gerät und liegt im Schlüsselbund bzw. Keystore.
 * - Im Web bleibt die Datenbank im MVP unverschlüsselt. Die App öffnet sie trotzdem über
 *   denselben Weg mit optionalem Schlüssel; Verschlüsselung ist später eine Einstellung hier.
 * - Beim Abmelden, beim Kontowechsel und wenn der Server das Gerät abgemeldet hat, verschwinden
 *   die lokalen Daten. Die App setzt die Schritte mit ihren Adaptern um (Roadmap-Schritt 3);
 *   ein Test dort prüft, dass es für jeden Eintrag in `LOCAL_DATA` einen Adapter gibt.
 * - Nicht übertragene Änderungen gehen dabei nie stillschweigend verloren (E13-Auflage): Die App
 *   bietet vorher Upload oder Export an. Hat der Server das Gerät abgemeldet, sichert sie die
 *   Änderungen in einem Rettungspaket und bietet nach dem Neuabgleich Wiederherstellung oder Export an.
 */

export type Platform = 'ios' | 'android' | 'web';
export type LocalEncryption = 'required' | 'none';

export const LOCAL_ENCRYPTION: Readonly<Record<Platform, LocalEncryption>> = {
  ios: 'required',
  android: 'required',
  web: 'none',
};

/**
 * Alles, was die App lokal ablegt, in der Reihenfolge des Löschens: erst die Verbindung trennen,
 * dann den Schlüssel, damit die Datenbank sofort unlesbar ist, auch wenn das Löschen der
 * Dateien unterbrochen wird.
 */
export const LOCAL_DATA = [
  'sync-session',
  'database-key',
  'database',
  'device-id',
  'auth-session',
  'app-cache',
  'temp-files',
  'rescue-bundle',
] as const;
export type LocalData = (typeof LOCAL_DATA)[number];

export type WipeReason = 'sign-out' | 'account-switch' | 'device-revoked';

/**
 * Was mit nicht übertragenen Änderungen geschieht:
 * - `none`: Es gibt keine.
 * - `offer-export`: Vor dem Löschen Upload oder Export anbieten; danach bleibt nichts zurück.
 * - `keep-for-restore`: Vor dem Löschen in ein Rettungspaket sichern, das den Neuabgleich übersteht.
 *   Nach dem Neuabgleich bietet die App an, die Änderungen als neue Änderungen zu übernehmen oder zu exportieren.
 */
export type RescueMode = 'none' | 'offer-export' | 'keep-for-restore';

export interface WipePlan {
  /** Gerät beim Server abmelden, damit es keine Löschvermerke mehr festhält; ohne Netz entfällt das. */
  readonly revokeOnServer: boolean;
  /** Abmelden und Kontowechsel dürfen erst hochladen; ein abgemeldetes Gerät darf es nicht mehr. */
  readonly canUploadFirst: boolean;
  /** Änderungen, die noch nicht übertragen sind; die App nennt sie vorher. */
  readonly unsentChanges: number;
  readonly rescue: RescueMode;
  readonly erase: readonly LocalData[];
}

export function wipePlan(reason: WipeReason, pendingUploads: number): WipePlan {
  if (!Number.isInteger(pendingUploads) || pendingUploads < 0) {
    throw new RangeError(`Ungültige Zahl wartender Uploads: ${pendingUploads}`);
  }
  const revoked = reason === 'device-revoked';
  const rescue: RescueMode = pendingUploads === 0 ? 'none' : revoked ? 'keep-for-restore' : 'offer-export';
  return {
    revokeOnServer: !revoked,
    canUploadFirst: !revoked,
    unsentChanges: pendingUploads,
    rescue,
    // Ein abgemeldetes Gerät behält nur das Rettungspaket; beim Abmelden und Kontowechsel geht auch das.
    erase: revoked ? LOCAL_DATA.filter((data) => data !== 'rescue-bundle') : LOCAL_DATA,
  };
}

/**
 * Gehört die lokale Datenbank einem anderen Konto als die Sitzung, etwa nach einem
 * abgebrochenen Kontowechsel, löscht die App alles, bevor sie etwas öffnet.
 */
export function mustWipeBeforeOpening(localOwner: string | null, sessionUser: string): boolean {
  return localOwner !== null && localOwner !== sessionUser;
}
