import { Platform } from 'react-native';
import { STORAGE_KEYS } from '@shinka/sync';
import { COLORS, TYPOGRAPHY, WORLDS, type World } from '@shinka/ui';
import { deviceStorage } from '../sync/storage';

function startWorld(): World {
  try {
    const stored = deviceStorage.get(STORAGE_KEYS.world);
    return (WORLDS as readonly string[]).includes(stored ?? '') ? (stored as World) : 'yoru';
  } catch {
    return 'yoru';
  }
}

/**
 * Welt dieser Sitzung (ADR 0030): das, was das Gerät beim Start kennt, sonst Yoru. Die Farben stehen beim
 * Laden der Module fest; eine andere Welt gilt deshalb erst nach einem Neustart der App.
 */
export const world: World = startWorld();
export const colors = COLORS[world];
/** Helle Welten brauchen dunkle Symbole in der Statusleiste. */
export const statusBarStyle: 'light' | 'dark' = world === 'yoru' ? 'light' : 'dark';
export const scale = TYPOGRAPHY.scale;

/**
 * M PLUS 1 lädt app/_layout.tsx über expo-font; jede Stärke ist eine eigene Schrift. Ohne geladene
 * Schrift fällt das System auf seine eigene zurück.
 */
export const fonts = {
  regular: 'MPLUS1_400Regular',
  medium: 'MPLUS1_500Medium',
  bold: 'MPLUS1_700Bold',
  heavy: 'MPLUS1_800ExtraBold',
} as const;

/**
 * Die Siegel der Bereiche (築, 鍛 …) stehen im Prototyp in Shippori Mincho B1. Die Schrift ist mit
 * allen Zeichen sehr groß; bis zur Auswahl der benötigten Zeichen nimmt die App eine Mincho des Systems.
 */
export const sigilFont = Platform.select({
  ios: 'Hiragino Mincho ProN',
  android: 'serif',
  default: "'Shippori Mincho B1', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', 'Noto Serif JP', serif",
});

/** Bereichsfarbe mit Deckkraft, für Flächen hinter Siegeln und gewählten Chips. */
export function tint(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const channel = (offset: number) => parseInt(value.slice(offset, offset + 2), 16);
  return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, ${alpha})`;
}
