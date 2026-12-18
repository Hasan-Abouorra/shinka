import type { CommonPowerSyncDatabase } from '@powersync/common';

/**
 * Auf iOS und Android öffnet die App die Datenbank verschlüsselt über SQLCipher (ADR 0012). Das
 * folgt im zweiten Teil von Roadmap-Schritt 3; bis dahin synchronisiert nur das Web.
 */
export function openDatabase(userId: string): CommonPowerSyncDatabase {
  throw new Error(`Synchronisierung auf diesem Gerät folgt in Schritt 3, Teil 2 (Konto ${userId.slice(0, 8)})`);
}
