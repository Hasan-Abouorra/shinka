import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { secureStore } from './secure';
import { utf8Bytes, utf8Text } from './utf8';

export interface EncryptedFile {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  remove(): Promise<void>;
}

/**
 * Text in einer Datei der App, verschlüsselt mit AES-GCM; der Schlüssel liegt im Schlüsselbund
 * bzw. Keystore (ADR 0019). Für Werte, die für den Schlüsselbund zu groß werden können. Ohne
 * Schlüssel ist die Datei wertlos und verschwindet beim nächsten Lesen.
 */
export function encryptedFile(fileName: string, keyName: string): EncryptedFile {
  const file = () => new File(Paths.document, fileName);
  const remove = async () => {
    const current = file();
    if (current.exists) {
      current.delete();
    }
    await secureStore.remove(keyName);
  };
  return {
    async read() {
      const current = file();
      if (!current.exists) {
        return null;
      }
      try {
        const encoded = await secureStore.get(keyName);
        if (encoded === null) {
          throw new Error('Schlüssel fehlt');
        }
        const key = await AESEncryptionKey.import(encoded, 'hex');
        return utf8Text(await aesDecryptAsync(AESSealedData.fromCombined(await current.bytes()), key));
      } catch {
        await remove();
        return null;
      }
    },
    async write(text) {
      const key = await AESEncryptionKey.generate();
      const sealed = await aesEncryptAsync(utf8Bytes(text), key);
      await secureStore.set(keyName, await key.encoded('hex'));
      await file().write(await sealed.combined());
    },
    remove,
  };
}
