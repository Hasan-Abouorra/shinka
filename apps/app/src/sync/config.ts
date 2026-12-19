/**
 * Adressen der Dienste aus der Build-Umgebung. Expo setzt `EXPO_PUBLIC_*` beim Bauen ein. Ohne API
 * und PowerSync bleibt die Synchronisierung aus. Angemeldet wird über Supabase (E2), sobald dessen
 * Adresse und öffentlicher Schlüssel gesetzt sind; den Test-Anmeldedienst gibt es nur in
 * Entwicklung und automatischen Tests, nie im Betrieb (ADR 0018, ADR 0019).
 */
export interface SupabaseConfig {
  /** Projektadresse, etwa `https://<projekt>.supabase.co`. */
  readonly url: string;
  /** Öffentlicher Schlüssel (`sb_publishable_…`); er darf in der App stehen. */
  readonly publishableKey: string;
}

export interface SyncConfig {
  readonly apiUrl: string;
  readonly powerSyncUrl: string;
  readonly supabase: SupabaseConfig | null;
  readonly testLoginUrl: string | null;
}

export function syncConfig(): SyncConfig | null {
  const apiUrl = process.env.EXPO_PUBLIC_SHINKA_API_URL;
  const powerSyncUrl = process.env.EXPO_PUBLIC_SHINKA_POWERSYNC_URL;
  if (!apiUrl || !powerSyncUrl) {
    return null;
  }
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return {
    apiUrl,
    powerSyncUrl,
    supabase: supabaseUrl && publishableKey ? { url: supabaseUrl.replace(/\/+$/, ''), publishableKey } : null,
    testLoginUrl: process.env.EXPO_PUBLIC_SHINKA_TEST_LOGIN_URL || null,
  };
}
