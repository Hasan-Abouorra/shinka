import { MAX_PLANNED_SETS, MAX_REPS, MAX_REST_SECONDS, MAX_WEIGHT_KG, type PlannedExercise } from '@shinka/lenses';

/** Eine Übung, wie das Formular sie liefert; geprüft wird sie beim Speichern gegen das Schema. */
export interface ExerciseDraft {
  readonly name: string;
  readonly sets: number;
  readonly reps: number;
  /** `null`: Körpergewicht. */
  readonly weightKg: number | null;
  /** `null`: Standardpause von 90 Sekunden. */
  readonly restSeconds: number | null;
}

/** Eingaben des Formulars als Text, so wie sie in den Feldern stehen. */
export interface ExerciseFields {
  readonly name: string;
  readonly sets: string;
  readonly reps: string;
  readonly weight: string;
  readonly rest: string;
}

export const EMPTY_FIELDS: ExerciseFields = { name: '', sets: '3', reps: '8', weight: '', rest: '' };

export type ParsedExercise = { readonly ok: true; readonly draft: ExerciseDraft } | { readonly ok: false; readonly message: string };

function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^\d+$/u.test(trimmed) ? Number.parseInt(trimmed, 10) : null;
}

/** „82,5“ und „82.5“; leer heißt nichts angegeben. */
function decimal(text: string): number | null | 'invalid' {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') {
    return null;
  }
  return /^\d+(\.\d+)?$/u.test(trimmed) ? Number.parseFloat(trimmed) : 'invalid';
}

/** Prüft das Formular mit Meldungen, die sagen, was zu ändern ist. */
export function parseExerciseFields(fields: ExerciseFields): ParsedExercise {
  const name = Array.from(fields.name.trim().replace(/\s+/gu, ' ')).slice(0, 80).join('');
  if (name === '') {
    return { ok: false, message: 'Gib der Übung einen Namen.' };
  }
  const sets = wholeNumber(fields.sets);
  if (sets === null || sets < 1 || sets > MAX_PLANNED_SETS) {
    return { ok: false, message: `Sätze: eine ganze Zahl von 1 bis ${MAX_PLANNED_SETS}.` };
  }
  const reps = wholeNumber(fields.reps);
  if (reps === null || reps < 1 || reps > MAX_REPS) {
    return { ok: false, message: `Wiederholungen: eine ganze Zahl von 1 bis ${MAX_REPS}.` };
  }
  const weight = decimal(fields.weight);
  if (weight === 'invalid' || (weight !== null && weight > MAX_WEIGHT_KG)) {
    return { ok: false, message: `Gewicht: eine Zahl bis ${MAX_WEIGHT_KG} kg, leer für Körpergewicht.` };
  }
  const rest = fields.rest.trim() === '' ? null : wholeNumber(fields.rest);
  if (fields.rest.trim() !== '' && (rest === null || rest > MAX_REST_SECONDS)) {
    return { ok: false, message: `Pause: Sekunden von 0 bis ${MAX_REST_SECONDS}, leer für 90.` };
  }
  return {
    ok: true,
    draft: { name, sets, reps, weightKg: weight === null || weight === 0 ? null : Math.round(weight * 100) / 100, restSeconds: rest },
  };
}

/** Felder zum Bearbeiten einer vorhandenen Übung. */
export function fieldsOf(exercise: PlannedExercise): ExerciseFields {
  return {
    name: exercise.name,
    sets: String(exercise.sets),
    reps: String(exercise.reps),
    weight: exercise.weightKg === null ? '' : exercise.weightKg.toLocaleString('de-DE', { maximumFractionDigits: 2 }),
    rest: exercise.restSeconds === null ? '' : String(exercise.restSeconds),
  };
}

/** „82,5 kg“ oder „Körpergewicht“. */
export function weightLabel(weightKg: number | null): string {
  return weightKg === null ? 'Körpergewicht' : `${weightKg.toLocaleString('de-DE', { maximumFractionDigits: 2 })} kg`;
}

/** „82,5 kg × 8“ für einen Satz, bei Körpergewicht „8 Wdh.“. */
export function setLabel(values: { readonly reps: number; readonly weightKg: number | null }): string {
  return values.weightKg === null ? `${values.reps} Wdh.` : `${weightLabel(values.weightKg)} × ${values.reps}`;
}

/** Volumen in ganzen Kilogramm mit Tausenderpunkt: „2.340 kg“. */
export function volumeLabel(kg: number): string {
  return `${Math.round(kg).toLocaleString('de-DE')} kg`;
}
