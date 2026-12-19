import type { KeyValueStore } from '@shinka/sync';
import { secureStore } from './secure';

/**
 * Kleine Werte, die das Gerät über einen Neustart behält, etwa Geräte-ID und Sitzung (ADR 0012):
 * auf iOS und Android im Schlüsselbund bzw. Keystore.
 */
export const deviceStorage = {
  get(key: string): string | null {
    return secureStore.getSync(key);
  },
  set(key: string, value: string): void {
    secureStore.setSync(key, value);
  },
  remove(key: string): void {
    void secureStore.remove(key);
  },
};

/** Dieselben Werte für die Abläufe aus `@shinka/sync`. */
export const keyValueStore: KeyValueStore = {
  get: (key) => secureStore.get(key),
  set: (key, value) => secureStore.set(key, value),
  remove: (key) => secureStore.remove(key),
};
