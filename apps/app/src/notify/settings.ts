import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '@shinka/sync';
import { deviceStorage } from '../sync/storage';
import { notifySettingsOf, type NotifySettings } from './plan';

/**
 * Schalter der Benachrichtigungen je Gerät (ADR 0035, Punkt 5): im Speicher des Geräts, nicht synchronisiert. Beim
 * Abmelden löscht die App den Wert (Punkt 7) und vergisst ihn hier.
 */
const listeners = new Set<() => void>();
let cached: NotifySettings | null = null;

export function notifySettings(): NotifySettings {
  cached ??= notifySettingsOf(deviceStorage.get(STORAGE_KEYS.notifications));
  return cached;
}

function publish(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function saveNotifySettings(next: NotifySettings): void {
  deviceStorage.set(STORAGE_KEYS.notifications, JSON.stringify(next));
  cached = next;
  publish();
}

export function forgetNotifySettings(): void {
  cached = null;
  publish();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useNotifySettings(): NotifySettings {
  return useSyncExternalStore(subscribe, notifySettings, notifySettings);
}
