import type { CommonPowerSyncDatabase } from '@powersync/common';
import { PowerSyncDatabase } from '@powersync/react-native';
import { databaseFileName, localSchema } from '@shinka/sync';
import { databaseKey } from './database-key';

/**
 * Unterverzeichnis für alle Datenbankdateien der App, relativ zum Standardort von op-sqlite
 * (iOS: Library, Android: databases). So lassen sie sich beim Abmelden vollständig entfernen.
 */
export const DATABASE_DIRECTORY = 'shinka';

/**
 * Öffnet die lokale Datenbank auf iOS und Android verschlüsselt über SQLCipher (ADR 0012), eine
 * Datei je Konto, damit Daten zweier Konten nie zusammenkommen.
 */
export async function openDatabase(userId: string): Promise<CommonPowerSyncDatabase> {
  const encryptionKey = await databaseKey();
  return new PowerSyncDatabase({
    schema: localSchema,
    database: {
      dbFilename: databaseFileName(userId),
      dbLocation: DATABASE_DIRECTORY,
      sqliteOptions: { encryptionKey },
    },
  });
}
