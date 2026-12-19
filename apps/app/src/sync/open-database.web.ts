import type { CommonPowerSyncDatabase } from '@powersync/common';
import { PowerSyncDatabase } from '@powersync/web';
import { databaseFileName, localSchema } from '@shinka/sync';

/** Die Worker kopiert `powersync-web copy-assets` beim Bauen nach `public/@powersync`. */
const WORKER = '/@powersync/worker.js';

/**
 * Öffnet die lokale Datenbank im Browser, eine Datei je Konto, damit Daten zweier Konten nie
 * zusammenkommen (ADR 0012). Im Web bleibt sie im MVP unverschlüsselt.
 */
export async function openDatabase(userId: string): Promise<CommonPowerSyncDatabase> {
  return new PowerSyncDatabase({
    schema: localSchema,
    database: { dbFilename: databaseFileName(userId), worker: WORKER },
    sync: { worker: WORKER },
  });
}
