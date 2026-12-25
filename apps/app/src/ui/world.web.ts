import { STORAGE_KEYS } from '@shinka/sync';
import type { World } from '@shinka/ui';
import { deviceStorage } from '../sync/storage';

/** Merkt sich die Welt für den nächsten Start der App (ADR 0030); im Browser im localStorage. */
export function rememberWorld(world: World): void {
  deviceStorage.set(STORAGE_KEYS.world, world);
}

/**
 * Im Browser gilt eine neue Welt sofort: Die Seite lädt neu, und die Farben stehen beim Laden fest. Mit `path` lädt sie
 * diese Seite statt der aktuellen, etwa nach dem Kaltstart Home oder das Formular einer Sprache (ADR 0041).
 */
export function applyWorld(world: World, path?: string): boolean {
  rememberWorld(world);
  if (path === undefined) {
    globalThis.location.reload();
  } else {
    globalThis.location.assign(path);
  }
  return true;
}
