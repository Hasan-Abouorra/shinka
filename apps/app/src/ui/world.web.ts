import { STORAGE_KEYS } from '@shinka/sync';
import type { World } from '@shinka/ui';
import { deviceStorage } from '../sync/storage';

/** Merkt sich die Welt für den nächsten Start der App (ADR 0030); im Browser im localStorage. */
export function rememberWorld(world: World): void {
  deviceStorage.set(STORAGE_KEYS.world, world);
}

/** Im Browser gilt eine neue Welt sofort: Die Seite lädt neu, und die Farben stehen beim Laden fest. */
export function applyWorld(world: World): boolean {
  rememberWorld(world);
  globalThis.location.reload();
  return true;
}
