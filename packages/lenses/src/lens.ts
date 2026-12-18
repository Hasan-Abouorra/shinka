/**
 * Fachliche Seite einer Lens, ohne UI (Grundprinzip, ADR 0010). Jede Lens liegt in
 * einem eigenen Ordner unter src/lenses und bringt ihre versionierten Schemas mit.
 * Karte und Detailansicht ordnet die App getrennt davon zu (apps/app/src/lens-views.ts).
 * Fortschritt je Lens kommt mit den Roadmap-Schritten 5 und 6 dazu.
 */
import type { EventType, StatId } from '@shinka/core';
import type { LensCapture } from './capture/signals';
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
  /** Woran die Schnellerfassung die Lens erkennt und welche Angaben sie daraus liest. */
  readonly capture: LensCapture<{ readonly lens: string }>;
}
