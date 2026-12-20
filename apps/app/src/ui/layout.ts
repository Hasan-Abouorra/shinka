import { Platform, useWindowDimensions } from 'react-native';

/**
 * Bildschirmklassen aus dem Konzept („UX auf Mobile, Tablet und Desktop“): Smartphone mit Tab-Leiste
 * unten, Tablet mit schmaler Leiste links, Desktop mit Seitenleiste. Auf Tablet und Desktop stehen
 * Liste und Details nebeneinander.
 */
export type Layout = 'phone' | 'tablet' | 'desktop';

export const TABLET_MIN_WIDTH = 768;
export const DESKTOP_MIN_WIDTH = 1024;

export function layoutFor(width: number): Layout {
  if (width >= DESKTOP_MIN_WIDTH) {
    return 'desktop';
  }
  return width >= TABLET_MIN_WIDTH ? 'tablet' : 'phone';
}

export function useLayout(): Layout {
  return layoutFor(useWindowDimensions().width);
}

/** Im Browser mit Maus oder Trackpad; nur dort lassen sich Karten ziehen, ohne das Scrollen zu stören. */
export function hasFinePointer(): boolean {
  if (Platform.OS !== 'web' || typeof globalThis.matchMedia !== 'function') {
    return false;
  }
  return globalThis.matchMedia('(pointer: fine)').matches;
}

/** Tastenkürzel und Befehlspalette gibt es im Browser. */
export const hasKeyboardShortcuts = Platform.OS === 'web';

/** Anzeige des Kürzels für die Befehlspalette: ⌘K auf dem Mac, sonst Strg+K. */
export function paletteShortcut(): string {
  const platform = typeof globalThis.navigator === 'object' ? (globalThis.navigator.platform ?? '') : '';
  return /mac|iphone|ipad/i.test(platform) ? '⌘K' : 'Strg+K';
}
