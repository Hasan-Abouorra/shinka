import { STORAGE_KEYS } from '@shinka/sync';
import type { World } from '@shinka/ui';
import { deviceStorage } from '../sync/storage';

/**
 * Merkt sich die Welt für den nächsten Start der App (ADR 0030). Auf iOS und Android lädt die App dafür
 * nicht neu: Die Datenbank und der Abgleich laufen nativ weiter, ein Neuladen nur von JavaScript ist dort
 * nicht erprobt. Die Welt gilt deshalb ab dem nächsten Start.
 */
export function rememberWorld(world: World): void {
  deviceStorage.set(STORAGE_KEYS.world, world);
}

/** Gibt zurück, ob die App neu lädt; auf iOS und Android nicht. */
export function applyWorld(world: World): boolean {
  rememberWorld(world);
  return false;
}
