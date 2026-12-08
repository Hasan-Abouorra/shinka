/**
 * Prüfung zur Übersetzungszeit: Jede Nutzlast, die der Domänenkern als Typ
 * erlaubt, muss in das passende Zod-Schema passen. Weicht ein Typ ab, schlägt
 * `pnpm typecheck` fehl. Laufzeitwerte prüft events-alignment.test.ts.
 */
import type { EventPayloads } from '@shinka/core';
import type { z } from 'zod';
import type {
  cardReviewedV1,
  focusSessionCompletedV1,
  insightCapturedV1,
  questCompletedV1,
  setLoggedV1,
  stepCompletedV1,
} from '../src';

type Extends<A, B> = [A] extends [B] ? true : false;
type Assert<T extends true> = T;

export type EventPayloadTypesMatchSchemas = [
  Assert<Extends<EventPayloads['quest.completed'], z.input<typeof questCompletedV1>>>,
  Assert<Extends<EventPayloads['dev.step_completed'], z.input<typeof stepCompletedV1>>>,
  Assert<Extends<EventPayloads['fitness.set_logged'], z.input<typeof setLoggedV1>>>,
  Assert<Extends<EventPayloads['language.card_reviewed'], z.input<typeof cardReviewedV1>>>,
  Assert<Extends<EventPayloads['knowledge.insight_captured'], z.input<typeof insightCapturedV1>>>,
  Assert<Extends<EventPayloads['focus.session_completed'], z.input<typeof focusSessionCompletedV1>>>,
];
