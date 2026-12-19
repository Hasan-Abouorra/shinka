import * as SecureStore from 'expo-secure-store';

/**
 * Schlüsselbund (iOS) bzw. Keystore (Android): nur auf diesem Gerät, nicht in Backups, lesbar ab
 * dem ersten Entsperren nach dem Start, damit die App später auch im Hintergrund abgleichen kann
 * (ADR 0012, ADR 0019).
 */
export const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export const secureStore = {
  get: (key: string) => SecureStore.getItemAsync(key, SECURE_OPTIONS),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value, SECURE_OPTIONS),
  remove: (key: string) => SecureStore.deleteItemAsync(key, SECURE_OPTIONS),
  getSync: (key: string) => SecureStore.getItem(key, SECURE_OPTIONS),
  setSync: (key: string, value: string) => SecureStore.setItem(key, value, SECURE_OPTIONS),
};
