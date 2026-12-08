/**
 * Fachliche Seite einer Lens, ohne UI (Grundprinzip, ADR 0010). Jede Lens liegt in
 * einem eigenen Ordner unter src/lenses und bringt ihre versionierten Schemas mit.
 * Karte und Detailansicht ordnet die App getrennt davon zu (apps/app/src/lens-views.ts).
 * Typerkennung, Fortschritt und XP-Regeln kommen mit den Roadmap-Schritten 4 bis 6 dazu.
 */
import type { EventType, StatId } from '@shinka/core';
import type { PayloadFamily } from './payload';
import type { SharedItemKind } from './shared/items';

export interface LensModule {
  readonly id: string;
  /** Allgemeine Quests zahlen auf keine Stat ein. */
  readonly stat: StatId | null;
  readonly questPayload: PayloadFamily;
  /** Geteilte Elementarten aus src/shared, die diese Lens ebenfalls führt. */
  readonly sharedItems: readonly SharedItemKind[];
  /** Elementarten, die diese Lens einführt, mit ihren Schemas. */
  readonly items: { readonly [kind: string]: PayloadFamily };
  /** Ereignisse, die diese Lens auslöst; ihre Typen stehen im Domänenkern. */
  readonly events: { readonly [type in EventType]?: PayloadFamily };
}
