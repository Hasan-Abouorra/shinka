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

/** Eine Datei, die die App zum Sichern anbietet, etwa ein Export (ADR 0031, Punkt 6). */
export interface TextFile {
  readonly name: string;
  readonly text: string;
  readonly mimeType: 'application/json' | 'text/csv';
  /** Für Tabellenprogramme: Die CSV-Datei beginnt wie beim Server mit der Byte-Reihenfolge-Marke. */
  readonly byteOrderMark?: boolean;
  readonly title: string;
}

/** Bietet eine Textdatei auf iOS und Android über das Teilen-Menü an; die temporäre Datei verschwindet danach. */
export async function saveTextFile(text: TextFile): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Teilen ist auf diesem Gerät nicht möglich');
  }
  const file = new File(tempDirectory(), text.name);
  await file.write(text.byteOrderMark === true ? `\uFEFF${text.text}` : text.text);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: text.mimeType,
      UTI: text.mimeType === 'text/csv' ? 'public.comma-separated-values-text' : 'public.json',
      dialogTitle: text.title,
    });
  } finally {
    if (file.exists) {
      file.delete();
    }
  }
}
