import type { ChangeSet } from '@shinka/sync';

/** Auf iOS und Android teilt die App die Datei über das System; das folgt in Schritt 3, Teil 2b. */
export async function saveChangeSet(set: ChangeSet): Promise<void> {
  throw new Error(`Sichern als Datei folgt auf diesem Gerät in Teil 2b (${set.changes.length} Änderungen)`);
}
