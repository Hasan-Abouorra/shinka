/**
 * Ritual-Lens für Personal Growth (E11, ADR 0013): Journaling, Meditation, Tagesreflexion,
 * Wochenreviews und persönliche Routinen. Zahlt auf GRW ein. Bewusst schlank:
 *
 * - Checklisten über die geteilten Schritte (`step`). Bei wiederkehrenden Ritualen setzt die
 *   App die Haken zurück, sobald ein Termin erledigt ist.
 * - Zeitmessung über `plannedMinutes` und die vorhandenen Ereignisse: `focus.session_completed`
 *   für jede gemessene Einheit, `quest.completed` mit `effortMinutes` für den erledigten Termin.
 *   Es gibt keinen eigenen Ereignistyp.
 * - Optionale Reflexionsfelder: Fragen (`prompt`) gehören zum Ritual, Antworten (`reflection`)
 *   zu einem Termin. Beides sind eigene Zeilen, damit zwei Geräte sich ergänzen (R1).
 *   Antworten sind persönliche Inhalte und landen nie in Logs (E10).
 */
import { z } from 'zod';
import type { LensModule } from '../../lens';
import { definePayloadFamily } from '../../payload';
import { localDay, multiLineText, singleLineText, uuidV7 } from '../../primitives';
import { RITUAL_PRACTICES, ritualCapture } from './capture';

export const ritualQuestV1 = z.strictObject({
  v: z.literal(1),
  practice: z.enum(RITUAL_PRACTICES),
  /** Geplante Dauer für den Timer, etwa zehn Minuten Meditation. */
  plannedMinutes: z.int().min(1).max(240).optional(),
});

export const promptItemV1 = z.strictObject({
  v: z.literal(1),
  text: singleLineText(300),
});

export const reflectionItemV1 = z.strictObject({
  v: z.literal(1),
  /** Termin, zu dem die Antwort gehört: Tag eines wiederkehrenden Rituals oder `once`. */
  occurrence: z.union([z.literal('once'), localDay()]),
  /** Frage, auf die sie antwortet; ohne Frage ist es ein freier Eintrag. */
  promptId: uuidV7().optional(),
  text: multiLineText(10_000),
});

export const ritualLens = {
  id: 'ritual',
  stat: 'GRW',
  questPayload: definePayloadFamily<z.infer<typeof ritualQuestV1>>('quest.ritual', [
    { version: 1, schema: ritualQuestV1 },
  ]),
  sharedItems: ['step'],
  items: {
    prompt: definePayloadFamily<z.infer<typeof promptItemV1>>('item.prompt', [{ version: 1, schema: promptItemV1 }]),
    reflection: definePayloadFamily<z.infer<typeof reflectionItemV1>>('item.reflection', [
      { version: 1, schema: reflectionItemV1 },
    ]),
  },
  events: {},
  capture: ritualCapture,
} as const satisfies LensModule;

export * from './capture';
