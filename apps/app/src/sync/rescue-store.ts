import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { parseChangeSet, type RescueStore } from '@shinka/sync';
import { secureStore } from './secure';
import { utf8Bytes, utf8Text } from './utf8';

const RESCUE_KEY = 'shinka.rescue-key';

function rescueFile(): File {
  return new File(Paths.document, 'shinka-rettungspaket.bin');
}

/**
 * Rettungspaket auf iOS und Android (ADR 0012, Punkt 4): Es übersteht das Löschen der Datenbank
 * samt ihres Schlüssels und ist deshalb eigens verschlüsselt, mit AES-GCM und einem eigenen
 * Schlüssel im Schlüsselbund bzw. Keystore. Ohne Schlüssel ist die Datei wertlos und verschwindet.
 */
export const nativeRescueStore: RescueStore = {
  async load() {
    const file = rescueFile();
    if (!file.exists) {
      return null;
    }
    const encoded = await secureStore.get(RESCUE_KEY);
    try {
      if (encoded === null) {
        throw new Error('Schlüssel des Rettungspakets fehlt');
      }
      const key = await AESEncryptionKey.import(encoded, 'hex');
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(await file.bytes()), key);
      const set = parseChangeSet(utf8Text(plain));
      if (set === null) {
        throw new Error('Rettungspaket unlesbar');
      }
      return set;
    } catch {
      await nativeRescueStore.remove();
      return null;
    }
  },

  async save(set) {
    const key = await AESEncryptionKey.generate();
    const sealed = await aesEncryptAsync(utf8Bytes(JSON.stringify(set)), key);
    await secureStore.set(RESCUE_KEY, await key.encoded('hex'));
    await rescueFile().write(await sealed.combined());
  },

  async remove() {
    const file = rescueFile();
    if (file.exists) {
      file.delete();
    }
    await secureStore.remove(RESCUE_KEY);
  },
};
