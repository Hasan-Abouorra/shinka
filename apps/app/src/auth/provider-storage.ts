import type { SupportedStorage } from '@supabase/auth-js';
import { STORAGE_KEYS } from '@shinka/sync';
import { encryptedFile, type EncryptedFile } from '../sync/encrypted-file';

/**
 * Sitzung beim Anmeldedienst auf iOS und Android: Sie enthält das Refresh-Token und kann größer
 * werden, als der Schlüsselbund verlässlich fasst. Deshalb liegt sie verschlüsselt in einer Datei,
 * mit eigenem Schlüssel im Schlüsselbund bzw. Keystore (ADR 0019).
 */
const KNOWN_KEYS = [STORAGE_KEYS.authProvider, `${STORAGE_KEYS.authProvider}-code-verifier`, `${STORAGE_KEYS.authProvider}-user`];

function fileFor(key: string): EncryptedFile {
  const name = key.replace(/[^a-z0-9-]/gi, '-');
  return encryptedFile(`${name}.bin`, `${name}.key`);
}

export const providerStorage: SupportedStorage = {
  getItem: (key) => fileFor(key).read(),
  setItem: (key, value) => fileFor(key).write(value),
  removeItem: (key) => fileFor(key).remove(),
};

export async function deleteProviderSession(): Promise<void> {
  for (const key of KNOWN_KEYS) {
    await fileFor(key).remove();
  }
}
