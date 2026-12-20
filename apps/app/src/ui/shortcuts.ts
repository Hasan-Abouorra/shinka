import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** Eine Taste und was sie tut. `mod` heißt Strg, auf dem Mac ⌘. */
export interface Shortcut {
  readonly key: string;
  readonly mod?: boolean;
  /** Auch während in ein Feld getippt wird, etwa Escape oder Strg+K. */
  readonly whileTyping?: boolean;
  readonly run: () => void;
}

interface KeyEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly target: unknown;
}

function isTyping(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) {
    return false;
  }
  const element = target as { tagName?: string; isContentEditable?: boolean };
  const tag = (element.tagName ?? '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || element.isContentEditable === true;
}

/** Welches Kürzel zu einem Tastendruck passt; ohne passendes `undefined`. */
export function shortcutFor(event: KeyEventLike, shortcuts: readonly Shortcut[]): Shortcut | undefined {
  const mod = event.ctrlKey || event.metaKey;
  if (event.altKey) {
    return undefined;
  }
  return shortcuts.find(
    (shortcut) =>
      shortcut.key.toLowerCase() === event.key.toLowerCase() &&
      (shortcut.mod === true) === mod &&
      (shortcut.whileTyping === true || !isTyping(event.target)),
  );
}

/**
 * Tastenkürzel im Browser (Konzept: „Tastatur zuerst“). Aktiv, solange `active` gilt, etwa nur auf
 * dem sichtbaren Screen; in Eingabefeldern nur die mit `whileTyping`.
 */
export function useShortcuts(shortcuts: readonly Shortcut[], active = true): void {
  const current = useRef(shortcuts);
  useEffect(() => {
    current.current = shortcuts;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || !active || typeof globalThis.document === 'undefined') {
      return undefined;
    }
    const listener = (event: KeyboardEvent) => {
      const shortcut = shortcutFor(event, current.current);
      if (shortcut !== undefined) {
        event.preventDefault();
        shortcut.run();
      }
    };
    globalThis.document.addEventListener('keydown', listener);
    return () => globalThis.document.removeEventListener('keydown', listener);
  }, [active]);
}
