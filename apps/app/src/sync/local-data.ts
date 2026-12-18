import type { LocalDataAdapters, OpenDatabase } from '@shinka/sync';

/**
 * Auf iOS und Android löschen eigene Adapter Schlüssel, verschlüsselte Datenbank und Dateien. Sie
 * kommen mit der Anbindung von SQLCipher in Schritt 3, Teil 2b; bis dahin synchronisiert nur das Web.
 */
export function localDataAdapters(database: () => OpenDatabase | null): LocalDataAdapters {
  void database;
  throw new Error('Lokale Daten auf diesem Gerät folgen in Schritt 3, Teil 2b');
}
