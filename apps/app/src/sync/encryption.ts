import type { CommonPowerSyncDatabase } from '@powersync/common';
import { ANDROID_DATABASE_PATH, IOS_LIBRARY_PATH } from '@op-engineering/op-sqlite';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { databaseFileName } from '@shinka/sync';
import { DATABASE_DIRECTORY } from './open-database';

/** So beginnt jede unverschlüsselte SQLite-Datei. */
const PLAIN_HEADER = 'SQLite format 3\u0000';

export interface EncryptionStatus {
  /** Version von SQLCipher, wenn die Verbindung verschlüsselt ist; sonst `null`. */
  readonly cipher: string | null;
  /** Ob die Datei auf dem Gerät ohne Schlüssel nicht als SQLite lesbar ist. */
  readonly fileEncrypted: boolean;
}

/**
 * Prüft auf dem Gerät selbst, ob die Datenbank verschlüsselt ist (ADR 0012): SQLCipher meldet
 * seine Version nur bei einer verschlüsselten Verbindung, und die Datei darf nicht mit dem
 * Kopf einer gewöhnlichen SQLite-Datei beginnen. Die Testansicht zeigt beides an.
 */
export async function encryptionStatus(database: CommonPowerSyncDatabase, userId: string): Promise<EncryptionStatus> {
  const row = await database.getOptional<{ cipher_version: string | null }>('PRAGMA cipher_version');
  const base = Platform.OS === 'ios' ? (IOS_LIBRARY_PATH as string) : (ANDROID_DATABASE_PATH as string);
  const file = new File(`file://${base}/${DATABASE_DIRECTORY}/${databaseFileName(userId)}`);
  const head = file.exists ? (await file.bytes()).slice(0, PLAIN_HEADER.length) : new Uint8Array();
  const plain = head.length === PLAIN_HEADER.length && [...head].every((byte, index) => byte === PLAIN_HEADER.charCodeAt(index));
  return { cipher: row?.cipher_version ?? null, fileEncrypted: file.exists && !plain };
}
