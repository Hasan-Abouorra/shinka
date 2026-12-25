import { describe, expect, it } from 'vitest';
import type { DeviceStatus } from '@shinka/sync';
import {
  agoLabel,
  deletionConfirmed,
  deviceList,
  exportFileName,
  lastSeenLabel,
  missingFromExport,
  pendingLine,
  platformName,
  revokedLine,
  syncStatusLine,
} from '../src/profile/account-data';

// Zeitpunkte in der Zeitzone der Testumgebung, damit Tage und Uhrzeiten überall gleich herauskommen.
const NOW = new Date(2026, 11, 25, 10, 0, 0);
const minutesBefore = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('Stand des Abgleichs (ADR 0031, Punkt 2)', () => {
  it('nennt, wie lange der letzte Abgleich her ist', () => {
    expect(agoLabel(new Date(NOW.getTime() - 30_000), NOW)).toBe('gerade eben');
    expect(agoLabel(minutesBefore(1), NOW)).toBe('vor einer Minute');
    expect(agoLabel(minutesBefore(5), NOW)).toBe('vor 5 Minuten');
    expect(agoLabel(minutesBefore(59), NOW)).toBe('vor 59 Minuten');
    expect(agoLabel(minutesBefore(60), NOW)).toBe('vor einer Stunde');
    expect(agoLabel(minutesBefore(3 * 60 + 20), NOW)).toBe('vor 3 Stunden');
    expect(agoLabel(new Date(2026, 11, 24, 8, 5), NOW)).toBe('am 24.12.2026 um 08:05');
    // Eine Uhr, die etwas vorgeht, macht aus einem künftigen Zeitpunkt kein „vor -1 Minuten“.
    expect(agoLabel(new Date(NOW.getTime() + 90_000), NOW)).toBe('gerade eben');
  });

  it('verbindet Verbindung und letzten Abgleich zu einem Satz', () => {
    expect(syncStatusLine({ connected: true, lastSyncedAt: null, pendingUploads: 0 }, NOW)).toBe('Verbunden, der erste Abgleich läuft.');
    expect(syncStatusLine({ connected: false, lastSyncedAt: null, pendingUploads: 0 }, NOW)).toBe(
      'Ohne Verbindung, noch nicht abgeglichen.',
    );
    expect(syncStatusLine({ connected: true, lastSyncedAt: minutesBefore(2), pendingUploads: 0 }, NOW)).toBe(
      'Verbunden, zuletzt abgeglichen vor 2 Minuten.',
    );
    expect(syncStatusLine({ connected: false, lastSyncedAt: minutesBefore(120), pendingUploads: 3 }, NOW)).toBe(
      'Ohne Verbindung, zuletzt abgeglichen vor 2 Stunden.',
    );
  });

  it('zählt wartende Änderungen und sagt, dass sie im Export fehlen', () => {
    expect(pendingLine(0)).toBe('Alle Änderungen sind beim Server.');
    expect(pendingLine(1)).toBe('1 Änderung wartet auf den Upload.');
    expect(pendingLine(4)).toBe('4 Änderungen warten auf den Upload.');
    expect(missingFromExport(1)).toBe('1 Änderung ist noch nicht beim Server und fehlt im Export.');
    expect(missingFromExport(2)).toBe('2 Änderungen sind noch nicht beim Server und fehlen im Export.');
  });
});

describe('Geräte (ADR 0031, Punkte 3 und 4)', () => {
  const THIS = '0193a5b0-7c00-7000-8000-00000000d001';
  const PHONE = '0193a5b0-7c00-7000-8000-00000000d002';
  const OLD = '0193a5b0-7c00-7000-8000-00000000d003';
  const LAPTOP = '0193a5b0-7c00-7000-8000-00000000d004';
  const UNKNOWN = '0193a5b0-7c00-7000-8000-00000000d005';

  it('benennt Geräte nach ihrer Plattform', () => {
    expect([platformName('ios'), platformName('android'), platformName('web')]).toEqual(['iOS', 'Android', 'Browser']);
    expect([platformName(null), platformName(undefined), platformName('windows')]).toEqual([
      'Weiteres Gerät',
      'Weiteres Gerät',
      'Weiteres Gerät',
    ]);
  });

  it('zählt den letzten Kontakt nach Kalendertagen des Geräts', () => {
    expect(lastSeenLabel(new Date(2026, 11, 25, 0, 5), NOW)).toBe('zuletzt heute');
    // Kurz vor Mitternacht ist schon gestern, auch wenn kaum zehn Stunden vergangen sind.
    expect(lastSeenLabel(new Date(2026, 11, 24, 23, 55), NOW)).toBe('zuletzt gestern');
    expect(lastSeenLabel(new Date(2026, 11, 22, 12, 0), NOW)).toBe('zuletzt vor 3 Tagen');
  });

  it('zeigt dieses Gerät zuerst, dann nach letztem Kontakt, und abgemeldete nur als Zahl', () => {
    const server: DeviceStatus[] = [
      { deviceId: LAPTOP, state: 'ACTIVE', lastSeenAt: minutesBefore(3 * 24 * 60).toISOString(), expiresAt: '2027-06-20T10:00:00Z' },
      { deviceId: OLD, state: 'REVOKED', lastSeenAt: minutesBefore(10).toISOString(), revokeReason: 'SIGNED_OUT' },
      // Dieses Gerät meldete sich zuletzt vor dem Telefon und steht trotzdem zuerst.
      { deviceId: PHONE, state: 'ACTIVE', lastSeenAt: minutesBefore(1).toISOString(), expiresAt: '2027-06-23T10:00:00Z' },
      { deviceId: THIS, state: 'ACTIVE', lastSeenAt: minutesBefore(45).toISOString(), expiresAt: '2027-06-23T10:00:00Z' },
      { deviceId: UNKNOWN, state: 'REVOKED', lastSeenAt: minutesBefore(5).toISOString(), revokeReason: 'REMOVED' },
    ];
    const platforms = new Map([
      [THIS, 'web'],
      [PHONE, 'android'],
      [OLD, 'web'],
    ]);
    const list = deviceList(server, platforms, THIS, NOW);
    expect(list.active.map((row) => [row.name, row.isThis, row.lastSeen])).toEqual([
      ['Browser', true, 'zuletzt heute'],
      ['Android', false, 'zuletzt heute'],
      ['Weiteres Gerät', false, 'zuletzt vor 3 Tagen'],
    ]);
    expect(list.active.map((row) => row.expires)).toEqual([null, null, null]);
    expect(list.revoked).toBe(2);
    expect([revokedLine(1), revokedLine(2)]).toEqual(['1 abgemeldetes Gerät', '2 abgemeldete Geräte']);
  });

  it('nennt bei einem bald ablaufenden Gerät den Tag, an dem es abläuft', () => {
    const expiresAt = new Date(2027, 0, 9, 12, 0).toISOString();
    const list = deviceList(
      [{ deviceId: PHONE, state: 'EXPIRING', lastSeenAt: minutesBefore(151 * 24 * 60).toISOString(), expiresAt }],
      new Map([[PHONE, 'ios']]),
      THIS,
      NOW,
    );
    expect(list.active).toEqual([
      {
        deviceId: PHONE,
        name: 'iOS',
        isThis: false,
        lastSeen: 'zuletzt vor 151 Tagen',
        expires: 'Läuft am 09.01.2027 ab, wenn es sich bis dahin nicht meldet.',
      },
    ]);
  });
});

describe('Export und Löschen (ADR 0031, Punkte 6 und 8)', () => {
  it('benennt die Dateien mit dem lokalen Tag', () => {
    expect(exportFileName('json', '2026-12-25')).toBe('shinka-export-2026-12-25.json');
    expect(exportFileName('csv', '2026-12-25')).toBe('shinka-vokabeln-2026-12-25.csv');
  });

  it('bestätigt die Löschung nur mit dem Wort „löschen“, in jeder Schreibweise', () => {
    for (const input of ['löschen', '  LÖSCHEN ', 'Löschen', 'loeschen', 'LOESCHEN']) {
      expect(deletionConfirmed(input)).toBe(true);
    }
    for (const input of ['', 'lösche', 'löschen!', 'loschen', 'ja', 'löschen löschen']) {
      expect(deletionConfirmed(input)).toBe(false);
    }
  });
});
