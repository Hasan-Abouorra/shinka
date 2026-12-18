/**
 * Adressen der Dienste aus der Build-Umgebung. Expo setzt `EXPO_PUBLIC_*` beim Bauen ein. Ohne API
 * und PowerSync bleibt die Synchronisierung aus; den Test-Anmeldedienst gibt es nur in Entwicklung
 * und automatischen Tests, nie im Betrieb (ADR 0018).
 */
export interface SyncConfig {
  readonly apiUrl: string;
  readonly powerSyncUrl: string;
  readonly testLoginUrl: string | null;
}

export function syncConfig(): SyncConfig | null {
  const apiUrl = process.env.EXPO_PUBLIC_SHINKA_API_URL;
  const powerSyncUrl = process.env.EXPO_PUBLIC_SHINKA_POWERSYNC_URL;
  if (!apiUrl || !powerSyncUrl) {
    return null;
  }
  return { apiUrl, powerSyncUrl, testLoginUrl: process.env.EXPO_PUBLIC_SHINKA_TEST_LOGIN_URL || null };
}
