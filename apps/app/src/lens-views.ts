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
}

export const LENS_VIEWS = {
  dev: { label: 'Entwicklung', color: 'dev' },
  fitness: { label: 'Fitness', color: 'fit' },
  language: { label: 'Sprachen', color: 'lng' },
  knowledge: { label: 'Wissen', color: 'knw' },
  ritual: { label: 'Rituale', color: 'grw' },
  general: { label: 'Allgemein', color: 'muted' },
} as const satisfies Record<LensId, LensView>;
