import { parseChangeSet, type RescueStore } from '@shinka/sync';
import { encryptedFile } from './encrypted-file';

const file = encryptedFile('shinka-rettungspaket.bin', 'shinka.rescue-key');

/**
 * Rettungspaket auf iOS und Android (ADR 0012, Punkt 4): Es übersteht das Löschen der Datenbank
 * samt ihres Schlüssels und ist deshalb eigens verschlüsselt, mit eigenem Schlüssel.
 */
export const nativeRescueStore: RescueStore = {
  async load() {
    const text = await file.read();
    if (text === null) {
      return null;
    }
    const set = parseChangeSet(text);
    if (set === null) {
      await file.remove();
    }
    return set;
  },
  save: (set) => file.write(JSON.stringify(set)),
  remove: () => file.remove(),
};
