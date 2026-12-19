import type { KeyValueStore } from '../src';

/** Kleine Werte im Speicher, wie der localStorage im Web. */
export function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { readonly values: Map<string, string> } {
  const values = new Map(Object.entries(initial));
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => {
      values.set(key, value);
    },
    remove: async (key) => {
      values.delete(key);
    },
  };
}
