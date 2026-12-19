import type { LensId } from '@shinka/lenses';
import type { ColorTokens } from '@shinka/ui';

/**
 * Was die App zu jeder Lens zeigt. Die Lens-Definitionen in @shinka/lenses bleiben
 * ohne UI; die App ordnet ihnen hier Darstellung zu (ADR 0010). Fehlt eine Lens
 * oder kommt eine unbekannte hinzu, bricht die Typprüfung.
 */
export interface LensView {
  readonly label: string;
  /** Farbrolle aus dem Designsystem; allgemeine Quests haben keine Bereichsfarbe. */
  readonly color: keyof ColorTokens;
  /** Siegel des Bereichs aus dem Prototyp; „Allgemein“ hat keinen eigenen und nimmt 事, die Sache. */
  readonly sigil: string;
}

export const LENS_VIEWS = {
  dev: { label: 'Entwicklung', color: 'dev', sigil: '築' },
  fitness: { label: 'Fitness', color: 'fit', sigil: '鍛' },
  language: { label: 'Sprachen', color: 'lng', sigil: '語' },
  knowledge: { label: 'Wissen', color: 'knw', sigil: '識' },
  ritual: { label: 'Rituale', color: 'grw', sigil: '成' },
  general: { label: 'Allgemein', color: 'muted', sigil: '事' },
} as const satisfies Record<LensId, LensView>;

/** Darstellung zu einer gespeicherten Lens; eine unbekannte zeigt die App wie „Allgemein“. */
export function lensViewOf(lens: string): LensView {
  return Object.prototype.hasOwnProperty.call(LENS_VIEWS, lens) ? LENS_VIEWS[lens as LensId] : LENS_VIEWS.general;
}
