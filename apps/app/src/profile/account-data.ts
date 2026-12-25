/**
 * Konto und Daten im Profil (Roadmap-Schritt 8, Teil 3; ADR 0031): Texte zum Stand des Abgleichs, die Liste
 * der eigenen Geräte und die Namen der Exportdateien. Rein und ohne React, damit Vitest sie prüft.
 */
import type { DeviceStatus } from '@shinka/sync';
import { changes } from '../account/text';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** Datum und Uhrzeit in der Zeitzone des Geräts, etwa „24.12.2026 um 18:30“. */
function dateAndTime(at: Date): string {
  return `${twoDigits(at.getDate())}.${twoDigits(at.getMonth() + 1)}.${at.getFullYear()} um ${twoDigits(at.getHours())}:${twoDigits(at.getMinutes())}`;
}

/** „gerade eben“, „vor 5 Minuten“, „vor 3 Stunden“, ältere mit Datum und Uhrzeit. */
export function agoLabel(at: Date, now: Date): string {
  const elapsed = Math.max(0, now.getTime() - at.getTime());
  if (elapsed < MINUTE) {
    return 'gerade eben';
  }
  if (elapsed < HOUR) {
    const minutes = Math.floor(elapsed / MINUTE);
    return minutes === 1 ? 'vor einer Minute' : `vor ${minutes} Minuten`;
  }
  if (elapsed < 24 * HOUR) {
    const hours = Math.floor(elapsed / HOUR);
    return hours === 1 ? 'vor einer Stunde' : `vor ${hours} Stunden`;
  }
  return `am ${dateAndTime(at)}`;
}

export interface SyncFacts {
  readonly connected: boolean;
  readonly lastSyncedAt: Date | null;
  readonly pendingUploads: number;
}

/** Stand des Abgleichs in einem Satz (ADR 0031, Punkt 2); nichts davon wird gespeichert. */
export function syncStatusLine(facts: SyncFacts, now: Date): string {
  if (facts.lastSyncedAt === null) {
    return facts.connected ? 'Verbunden, der erste Abgleich läuft.' : 'Ohne Verbindung, noch nicht abgeglichen.';
  }
  const ago = agoLabel(facts.lastSyncedAt, now);
  return facts.connected ? `Verbunden, zuletzt abgeglichen ${ago}.` : `Ohne Verbindung, zuletzt abgeglichen ${ago}.`;
}

/** Was auf den Upload wartet. */
export function pendingLine(pendingUploads: number): string {
  if (pendingUploads === 0) {
    return 'Alle Änderungen sind beim Server.';
  }
  return pendingUploads === 1 ? '1 Änderung wartet auf den Upload.' : `${changes(pendingUploads)} warten auf den Upload.`;
}

/** Hinweis vor einem Export, solange Änderungen fehlen (ADR 0031, Punkt 7). */
export function missingFromExport(pendingUploads: number): string {
  return pendingUploads === 1
    ? '1 Änderung ist noch nicht beim Server und fehlt im Export.'
    : `${changes(pendingUploads)} sind noch nicht beim Server und fehlen im Export.`;
}

export type DevicePlatform = 'ios' | 'android' | 'web';

const PLATFORM_NAMES: Readonly<Record<DevicePlatform, string>> = {
  ios: 'iOS',
  android: 'Android',
  web: 'Browser',
};

/** Name eines Geräts nach seiner Zeile in `devices`; ohne Zeile „Weiteres Gerät“ (ADR 0031, Punkt 3). */
export function platformName(platform: string | null | undefined): string {
  return platform === 'ios' || platform === 'android' || platform === 'web' ? PLATFORM_NAMES[platform] : 'Weiteres Gerät';
}

/** Lokaler Tag als Zahl, damit Tage in der Zeitzone des Geräts zählen, nicht in UTC. */
function dayNumber(at: Date): number {
  return Math.round(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / (24 * HOUR));
}

/** „zuletzt heute“, „zuletzt gestern“, „zuletzt vor 3 Tagen“, nach Kalendertagen des Geräts. */
export function lastSeenLabel(lastSeenAt: Date, now: Date): string {
  const days = Math.max(0, dayNumber(now) - dayNumber(lastSeenAt));
  if (days === 0) {
    return 'zuletzt heute';
  }
  return days === 1 ? 'zuletzt gestern' : `zuletzt vor ${days} Tagen`;
}

export interface DeviceRow {
  readonly deviceId: string;
  readonly name: string;
  readonly isThis: boolean;
  readonly lastSeen: string;
  /** Nur bei bald ablaufenden Geräten, etwa „Läuft am 23.06.2027 ab, wenn es sich nicht meldet.“ */
  readonly expires: string | null;
}

export interface DeviceList {
  /** Aktive und bald ablaufende Geräte, dieses zuerst, dann nach letztem Kontakt. */
  readonly active: readonly DeviceRow[];
  /** Abgemeldete Geräte erscheinen nur als Anzahl (ADR 0031, Punkt 4). */
  readonly revoked: number;
}

function expiryLabel(expiresAt: string | undefined): string | null {
  if (expiresAt === undefined) {
    return null;
  }
  const at = new Date(expiresAt);
  return `Läuft am ${twoDigits(at.getDate())}.${twoDigits(at.getMonth() + 1)}.${at.getFullYear()} ab, wenn es sich bis dahin nicht meldet.`;
}

export function deviceList(
  server: readonly DeviceStatus[],
  platforms: ReadonlyMap<string, string>,
  thisDevice: string,
  now: Date,
): DeviceList {
  const shown = server.filter((device) => device.state !== 'REVOKED');
  const sorted = [...shown].sort((a, b) => {
    if ((a.deviceId === thisDevice) !== (b.deviceId === thisDevice)) {
      return a.deviceId === thisDevice ? -1 : 1;
    }
    const byContact = Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
    if (byContact !== 0) {
      return byContact;
    }
    return a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : 0;
  });
  return {
    active: sorted.map((device) => ({
      deviceId: device.deviceId,
      name: platformName(platforms.get(device.deviceId)),
      isThis: device.deviceId === thisDevice,
      lastSeen: lastSeenLabel(new Date(device.lastSeenAt), now),
      expires: device.state === 'EXPIRING' ? expiryLabel(device.expiresAt) : null,
    })),
    revoked: server.length - shown.length,
  };
}

/** „1 abgemeldetes Gerät“, „3 abgemeldete Geräte“. */
export function revokedLine(count: number): string {
  return count === 1 ? '1 abgemeldetes Gerät' : `${count} abgemeldete Geräte`;
}

/** Namen der Exportdateien mit dem lokalen Tag (ADR 0031, Punkt 6). */
export function exportFileName(kind: 'json' | 'csv', day: string): string {
  return kind === 'json' ? `shinka-export-${day}.json` : `shinka-vokabeln-${day}.csv`;
}

/** Die Löschung gilt als bestätigt, wenn „löschen“ im Feld steht, in jeder Schreibweise, auch „loeschen“. */
export function deletionConfirmed(input: string): boolean {
  const word = input.trim().toLocaleLowerCase('de-DE');
  return word === 'löschen' || word === 'loeschen';
}
