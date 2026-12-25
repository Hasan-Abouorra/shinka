import { changeSetFileName, type ChangeSet } from '@shinka/sync';
import type { TextFile } from './save-file';

/** Bietet ungesendete Änderungen im Browser als JSON-Datei zum Herunterladen an. */
export async function saveChangeSet(set: ChangeSet): Promise<void> {
  download(new Blob([JSON.stringify(set, null, 2)], { type: 'application/json' }), changeSetFileName(set));
}

/** Bietet eine Textdatei, etwa einen Export, im Browser zum Herunterladen an (ADR 0031, Punkt 6). */
export async function saveTextFile(text: TextFile): Promise<void> {
  const content = text.byteOrderMark === true ? `\uFEFF${text.text}` : text.text;
  download(new Blob([content], { type: `${text.mimeType};charset=utf-8` }), text.name);
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    // Der Browser hat die Datei beim Klick übernommen; die Adresse wird nicht mehr gebraucht.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
