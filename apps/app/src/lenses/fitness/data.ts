import {
  itemPayloads,
  loggedSetPayload,
  occurrenceOf,
  parsePayload,
  setLoggedEvent,
  type LoggedSet,
  type PlannedExercise,
  type SetValues,
} from '@shinka/lenses';
import { localDayOf } from '@shinka/core';
import type { LocalWriter } from '@shinka/sync';
import type { ExerciseDraft } from './form';

/**
 * Lesen und Schreiben der Fitness-Lens (ADR 0022): Übungen des Plans und absolvierte Sätze sind eigene
 * Zeilen in `quest_items`. Alles geht über den Writer mit Feldstempeln und die Upload-Queue, also auch
 * ohne Netz.
 */

export interface FitnessItemRow {
  readonly id: string;
  readonly quest_id: string;
  readonly payload: string | null;
}

export const PLAN_OF_QUEST =
  "SELECT id, quest_id, payload FROM quest_items WHERE quest_id = ? AND kind = 'exercise' ORDER BY position, id";

/** Alle Sätze des Kontos: „Letztes Mal“ und Bestleistungen kommen auch aus anderen Quests. */
export const ALL_SETS = "SELECT id, quest_id, payload FROM quest_items WHERE kind = 'set'";

function json(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null') as unknown;
  } catch {
    return null;
  }
}

/** Übung aus einer Zeile; eine ungültige Nutzlast zeigt die Lens nicht. */
export function plannedExerciseOf(row: FitnessItemRow): PlannedExercise | null {
  const parsed = parsePayload(itemPayloads.exercise, json(row.payload));
  if (!parsed.ok) {
    return null;
  }
  const { name, sets, reps, weightKg, restSeconds } = parsed.payload;
  return { id: row.id, name, sets, reps, weightKg, restSeconds: restSeconds ?? null };
}

/** Satz aus einer Zeile, Version 1 gehoben auf Version 2. */
export function loggedSetOf(row: FitnessItemRow): LoggedSet | null {
  const parsed = parsePayload(itemPayloads.set, json(row.payload));
  if (!parsed.ok) {
    return null;
  }
  const { exerciseId, exercise, occurrence, reps, weightKg } = parsed.payload;
  return { id: row.id, questId: row.quest_id, exerciseId: exerciseId ?? null, exercise, occurrence, reps, weightKg };
}

function exercisePayload(draft: ExerciseDraft) {
  return itemPayloads.exercise.current.parse({
    v: 1,
    name: draft.name,
    sets: draft.sets,
    reps: draft.reps,
    weightKg: draft.weightKg,
    ...(draft.restSeconds === null ? {} : { restSeconds: draft.restSeconds }),
  });
}

export async function addExercise(writer: LocalWriter, questId: string, draft: ExerciseDraft, position: number): Promise<string> {
  const payload = exercisePayload(draft);
  return writer.insert('quest_items', { quest_id: questId, kind: 'exercise', position, done: false, payload, payload_version: payload.v });
}

export async function updateExercise(writer: LocalWriter, id: string, draft: ExerciseDraft): Promise<void> {
  // Die Version bleibt 1; geändert wird nur die Nutzlast (mit der Art als Feldgruppe, ADR 0011).
  await writer.update('quest_items', id, { payload: exercisePayload(draft) });
}

/** Entfernt eine Übung aus dem Plan; ihre absolvierten Sätze bleiben im Verlauf. */
export async function removeExercise(writer: LocalWriter, id: string): Promise<void> {
  await writer.remove('quest_items', id);
}

export interface WorkoutQuest {
  readonly id: string;
  readonly recurrence_rule: string | null;
  readonly due_on: string | null;
}

/**
 * Satz absolviert: eine neue Satz-Zeile für die laufende Einheit, danach das Ereignis mit ihrer ID.
 * Die XP kommen aus dem Ereignis, 5 FIT je Satz (Konzept, Abschnitt Gamification).
 */
export async function logSet(
  writer: LocalWriter,
  quest: WorkoutQuest,
  exercise: PlannedExercise,
  values: SetValues,
  context: { readonly now: string; readonly timeZone: string },
): Promise<string> {
  const occurrence = occurrenceOf(quest, localDayOf(context.now, context.timeZone));
  const payload = itemPayloads.set.current.parse(loggedSetPayload(exercise, occurrence, values));
  const id = await writer.insert('quest_items', { quest_id: quest.id, kind: 'set', position: 0, done: true, payload, payload_version: payload.v });
  const event = setLoggedEvent(quest.id, id, values, context);
  await writer.insert('events', {
    type: event.type,
    occurred_at: event.occurredAt,
    local_day: event.localDay,
    dedup_key: event.dedupKey,
    payload: event.payload,
  });
  return id;
}
