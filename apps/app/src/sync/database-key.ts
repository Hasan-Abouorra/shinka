import { secureStore } from './secure';
import { fillRandom } from './random';

/** Name des Schlüssels der lokalen Datenbank im Schlüsselbund bzw. Keystore (ADR 0012, `database-key`). */
const DATABASE_KEY = 'shinka.database-key';

/**
 * Schlüssel für SQLCipher: 32 Zufallsbytes, beim ersten Öffnen auf dem Gerät erzeugt. Er verlässt
 * das Gerät nie; beim Abmelden geht er als Erstes, damit die Datei sofort unlesbar ist.
 */
export async function databaseKey(): Promise<string> {
  const stored = await secureStore.get(DATABASE_KEY);
  if (stored !== null) {
    return stored;
  }
  const bytes = new Uint8Array(32);
  fillRandom(bytes);
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await secureStore.set(DATABASE_KEY, key);
  return key;
}

export function deleteDatabaseKey(): Promise<void> {
  return secureStore.remove(DATABASE_KEY);
}
