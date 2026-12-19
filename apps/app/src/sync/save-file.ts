import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { changeSetFileName, type ChangeSet } from '@shinka/sync';
import { tempDirectory } from './files';

/**
 * Bietet ungesendete Änderungen auf iOS und Android über das Teilen-Menü des Systems an, etwa zum
 * Sichern in Dateien. Die temporäre Datei verschwindet danach wieder.
 */
export async function saveChangeSet(set: ChangeSet): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Teilen ist auf diesem Gerät nicht möglich');
  }
  const file = new File(tempDirectory(), changeSetFileName(set));
  await file.write(JSON.stringify(set, null, 2));
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Ungesendete Änderungen sichern' });
  } finally {
    if (file.exists) {
      file.delete();
    }
  }
}
