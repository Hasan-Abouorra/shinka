import type { SupportedStorage } from '@supabase/auth-js';
import { keyValueStore } from '../sync/storage';

/** Sitzung beim Anmeldedienst im Browser: im localStorage wie die übrigen kleinen Werte. */
export const providerStorage: SupportedStorage = {
  getItem: (key) => keyValueStore.get(key),
  setItem: (key, value) => keyValueStore.set(key, value),
  removeItem: (key) => keyValueStore.remove(key),
};

export async function deleteProviderSession(): Promise<void> {
  // Im Web entfernt der Adapter `auth-session` den Wert direkt (createWebLocalData).
}
