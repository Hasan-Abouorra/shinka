import { STORAGE_KEYS, type KeyValueStore, type LocalDataAdapters } from './local-data';
import type { OpenDatabase } from './web-local-data';

/** Die Stellen auf iOS und Android, an denen die App etwas ablegt; die App bindet Expo-Module an. */
export interface NativeStorage {
  /** Schlüssel der Datenbank im Schlüsselbund bzw. Keystore entfernen. */
  deleteDatabaseKey(): Promise<void>;
  /** Das Verzeichnis mit allen Datenbankdateien der App entfernen, samt `-wal` und `-shm`. */
  deleteDatabaseFiles(): Promise<void>;
  /** Den Cache der App leeren. */
  clearCache(): Promise<void>;
  /** Temporäre Dateien der App entfernen, etwa eine Datei, die gerade geteilt wurde. */
  deleteTempFiles(): Promise<void>;
  /** Rettungspaket samt seinem Schlüssel entfernen. */
  deleteRescueBundle(): Promise<void>;
  /** Sitzung beim Anmeldedienst entfernen; sie liegt verschlüsselt in einer Datei, weil sie groß werden kann. */
  deleteProviderSession(): Promise<void>;
  /** Geplante und angezeigte Benachrichtigungen entfernen; sie enthalten Titel von Quests (ADR 0035, Punkt 7). */
  cancelNotifications(): Promise<void>;
  /** Widgets auf den Stand ohne Konto setzen; das Widget „Heute“ zeigt die Hauptquest (ADR 0035, Punkt 8). */
  clearWidgets(): Promise<void>;
}

export interface NativeLocalDataOptions {
  readonly database: () => OpenDatabase | null;
  readonly store: KeyValueStore;
  readonly native: NativeStorage;
}

/**
 * Löschadapter für iOS und Android (ADR 0012): Der Schlüssel geht vor der Datenbank, damit die
 * verschlüsselte Datei sofort unlesbar ist. Kleine Werte liegen im Schlüsselbund bzw. Keystore.
 */
export function createNativeLocalData(options: NativeLocalDataOptions): LocalDataAdapters {
  return {
    'sync-session': async () => {
      await options.database()?.disconnect();
    },
    'database-key': () => options.native.deleteDatabaseKey(),
    database: async () => {
      const database = options.database();
      if (database !== null) {
        try {
          await database.disconnectAndClear();
          await database.close();
        } catch {
          // Ohne Schlüssel lässt sich die Datei nicht mehr leeren; sie verschwindet gleich ganz.
        }
      }
      await options.native.deleteDatabaseFiles();
      await options.store.remove(STORAGE_KEYS.localOwner);
    },
    'device-id': () => options.store.remove(STORAGE_KEYS.deviceId),
    'auth-session': async () => {
      await options.store.remove(STORAGE_KEYS.authSession);
      await options.native.deleteProviderSession();
    },
    'app-cache': async () => {
      await options.native.clearCache();
      await options.native.cancelNotifications();
      await options.native.clearWidgets();
      await options.store.remove(STORAGE_KEYS.world);
      await options.store.remove(STORAGE_KEYS.notifications);
    },
    'temp-files': () => options.native.deleteTempFiles(),
    'rescue-bundle': () => options.native.deleteRescueBundle(),
  };
}
