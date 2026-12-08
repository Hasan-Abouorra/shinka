import { describe, expect, it } from 'vitest';
import { LOCAL_DATA, LOCAL_ENCRYPTION, mustWipeBeforeOpening, wipePlan } from '../src';

describe('Lokale Verschlüsselung', () => {
  it('verschlüsselt auf iOS und Android, im Web im MVP noch nicht', () => {
    expect(LOCAL_ENCRYPTION).toEqual({ ios: 'required', android: 'required', web: 'none' });
  });
});

describe('wipePlan', () => {
  it('löscht beim Abmelden und Kontowechsel alle lokalen Daten', () => {
    for (const reason of ['sign-out', 'account-switch'] as const) {
      expect(wipePlan(reason, 0).erase).toEqual(LOCAL_DATA);
    }
  });

  it('löscht bei einem abgemeldeten Gerät alles außer dem Rettungspaket', () => {
    expect(wipePlan('device-revoked', 0).erase).toEqual(LOCAL_DATA.filter((data) => data !== 'rescue-bundle'));
  });

  it('gibt nicht übertragene Änderungen nie stillschweigend auf', () => {
    expect(wipePlan('sign-out', 0).rescue).toBe('none');
    expect(wipePlan('sign-out', 2).rescue).toBe('offer-export');
    expect(wipePlan('account-switch', 2).rescue).toBe('offer-export');
    expect(wipePlan('device-revoked', 2).rescue).toBe('keep-for-restore');
  });

  it('macht die Datenbank zuerst unlesbar und trennt davor die Verbindung', () => {
    const order = wipePlan('sign-out', 0).erase;
    expect(order.indexOf('sync-session')).toBeLessThan(order.indexOf('database-key'));
    expect(order.indexOf('database-key')).toBeLessThan(order.indexOf('database'));
  });

  it('meldet das Gerät beim Server ab, außer es ist dort schon abgemeldet', () => {
    expect(wipePlan('sign-out', 0).revokeOnServer).toBe(true);
    expect(wipePlan('account-switch', 0).revokeOnServer).toBe(true);
    expect(wipePlan('device-revoked', 0).revokeOnServer).toBe(false);
  });

  it('nennt nicht übertragene Änderungen und erlaubt vorher den Upload, wo das noch geht', () => {
    expect(wipePlan('sign-out', 3)).toMatchObject({ unsentChanges: 3, canUploadFirst: true });
    expect(wipePlan('device-revoked', 3)).toMatchObject({ unsentChanges: 3, canUploadFirst: false });
    expect(() => wipePlan('sign-out', -1)).toThrow(RangeError);
  });
});

describe('mustWipeBeforeOpening', () => {
  it('verhindert, dass Daten zweier Konten zusammenkommen', () => {
    expect(mustWipeBeforeOpening(null, 'konto-a')).toBe(false);
    expect(mustWipeBeforeOpening('konto-a', 'konto-a')).toBe(false);
    expect(mustWipeBeforeOpening('konto-a', 'konto-b')).toBe(true);
  });
});
