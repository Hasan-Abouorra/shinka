import { GoTrueClient } from '@supabase/auth-js';
import { STORAGE_KEYS } from '@shinka/sync';
import type { SupabaseConfig } from '../sync/config';
import { providerStorage } from './provider-storage';

let client: GoTrueClient | null = null;

/**
 * Client für Supabase Auth (E2): Er speichert seine Sitzung unter `shinka.auth-provider`, damit
 * das Löschen beim Abmelden sie findet (ADR 0012), und erneuert das Zugangstoken selbst.
 */
export function supabaseAuth(config: SupabaseConfig): GoTrueClient {
  client ??= new GoTrueClient({
    url: `${config.url}/auth/v1`,
    headers: { apikey: config.publishableKey },
    storageKey: STORAGE_KEYS.authProvider,
    storage: providerStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  });
  return client;
}

/** Aktuelles Zugangstoken für die eigene API; der Client hat es bei Bedarf erneuert. */
export async function supabaseAccessToken(config: SupabaseConfig): Promise<string> {
  const { data, error } = await supabaseAuth(config).getSession();
  if (error !== null || data.session === null) {
    throw new Error('Keine Anmeldung bei Supabase');
  }
  return data.session.access_token;
}
