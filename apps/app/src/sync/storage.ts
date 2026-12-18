import type { KeyValueStore } from '@shinka/sync';

/**
 * Kleine Werte, die das Gerät über einen Neustart behält, etwa Geräte-ID und Sitzung (ADR 0012).
 * Im Web im localStorage, sonst nur im Speicher, bis die Anbindung für iOS und Android folgt.
 */
const memory = new Map<string, string>();

function local(): Storage | null {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

export const deviceStorage = {
  get(key: string): string | null {
    return local()?.getItem(key) ?? memory.get(key) ?? null;
  },
  set(key: string, value: string): void {
    const storage = local();
    if (storage === null) {
      memory.set(key, value);
    } else {
      storage.setItem(key, value);
    }
  },
  remove(key: string): void {
    local()?.removeItem(key);
    memory.delete(key);
  },
};

/** Dieselben Werte für die Abläufe aus `@shinka/sync`, die auch den Schlüsselbund bedienen. */
export const keyValueStore: KeyValueStore = {
  get: async (key) => deviceStorage.get(key),
  set: async (key, value) => deviceStorage.set(key, value),
  remove: async (key) => deviceStorage.remove(key),
};
