import { changeSetFileName, type ChangeSet } from '@shinka/sync';

/** Bietet ungesendete Änderungen im Browser als JSON-Datei zum Herunterladen an. */
export async function saveChangeSet(set: ChangeSet): Promise<void> {
  const blob = new Blob([JSON.stringify(set, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = changeSetFileName(set);
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    // Der Browser hat die Datei beim Klick übernommen; die Adresse wird nicht mehr gebraucht.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
