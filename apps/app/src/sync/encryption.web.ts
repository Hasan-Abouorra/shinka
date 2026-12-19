import type { CommonPowerSyncDatabase } from '@powersync/common';

export interface EncryptionStatus {
  readonly cipher: string | null;
  readonly fileEncrypted: boolean;
}

/** Im Browser bleibt die Datenbank im MVP unverschlüsselt (E10, ADR 0012, Punkt 2). */
export async function encryptionStatus(database: CommonPowerSyncDatabase, userId: string): Promise<EncryptionStatus> {
  void database;
  void userId;
  return { cipher: null, fileEncrypted: false };
}
