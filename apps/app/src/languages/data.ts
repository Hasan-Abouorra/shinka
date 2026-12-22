/**
 * Sprachen, Vorlagen, Einträge, Karten und Bewertungen auf dem Gerät (Roadmap-Schritt 6, Teil 1;
 * ADR 0024). Lesen über die lokale Datenbank, Schreiben über den Writer mit Feldstempeln; den
 * Kartenzustand nach FSRS rechnet die App aus den Bewertungen (ADR 0008).
 */
import { localDayOf } from '@shinka/core';
import {
  codeForName,
  directionOf,
  languageQuestV1,
  primaryLanguageOf,
  templateFor,
  vocabPayloads,
  type LanguageSettings,
  type VocabEntry,
  type VocabTemplate,
} from '@shinka/lenses';
import { dedupKeyFor, type EntityId, type RecallMethod, type RecognitionMethod, type ReviewRating } from '@shinka/core';
import type { LocalWriter } from '@shinka/sync';

export interface LanguageRow {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly base_language: string;
  readonly new_cards_per_day: number;
  readonly desired_retention: number;
  readonly ignore_marks: number | null;
  readonly daily_quest_id: string | null;
  readonly created_at: string | null;
}

export interface Language {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly direction: 'ltr' | 'rtl';
  readonly baseLanguage: string;
  readonly newCardsPerDay: number;
  /** Zwischen 0,70 und 0,97, wie FSRS sie braucht. */
  readonly desiredRetention: number;
  readonly ignoreMarks: boolean;
  readonly dailyQuestId: string | null;
}

export const LANGUAGE_COLUMNS =
  'id, name, code, base_language, new_cards_per_day, desired_retention, ignore_marks, daily_quest_id, created_at';
export const LANGUAGES = `SELECT ${LANGUAGE_COLUMNS} FROM languages ORDER BY name, id`;
export const LANGUAGE_BY_ID = `SELECT ${LANGUAGE_COLUMNS} FROM languages WHERE id = ?`;
export const TEMPLATE_OF_LANGUAGE =
  'SELECT id, payload FROM vocab_templates WHERE language_id = ? ORDER BY created_at, id LIMIT 1';
export const ENTRIES_OF_LANGUAGE =
  'SELECT id, payload, tags, created_at FROM vocab_entries WHERE language_id = ? ORDER BY created_at, id';
export const CARDS_OF_LANGUAGE = `SELECT c.id, c.entry_id, c.direction, c.created_at
FROM cards c JOIN vocab_entries e ON e.id = c.entry_id
WHERE e.language_id = ? ORDER BY c.created_at, c.id`;
export const REVIEWS_OF_LANGUAGE = `SELECT r.id, r.card_id, r.rating, r.method, r.reviewed_at
FROM review_logs r JOIN cards c ON c.id = r.card_id JOIN vocab_entries e ON e.id = c.entry_id
WHERE e.language_id = ?`;
/** Karten und Bewertungen mehrerer Sprachen, für die Zahlen in Liste und Board. */
export const CARDS_OF_LANGUAGES = `SELECT c.id, c.entry_id, c.direction, c.created_at, e.language_id
FROM cards c JOIN vocab_entries e ON e.id = c.entry_id`;
export const REVIEWS_OF_LANGUAGES = `SELECT r.id, r.card_id, r.rating, r.method, r.reviewed_at, e.language_id
FROM review_logs r JOIN cards c ON c.id = r.card_id JOIN vocab_entries e ON e.id = c.entry_id`;

/**
 * Heute wiedererkannte Karten (ADR 0026), für alle Sprachen; welche zu einer Sprache gehören, sieht der
 * Plan an ihren Karten. Je Karte und Tag gibt es ein Ereignis, doppelte zählt der Plan einmal.
 */
export const RECOGNITIONS_OF_DAY = `SELECT id, json_extract(payload, '$.cardId') AS card_id, json_extract(payload, '$.day') AS day
FROM events WHERE type = 'language.card_recognized' AND local_day = ?`;

/** Ob es das Wiedererkennen einer Karte an diesem Tag schon gibt. */
export const RECOGNITION_BY_KEY = "SELECT id FROM events WHERE type = 'language.card_recognized' AND dedup_key = ? LIMIT 1";

export interface RecognitionRow {
  readonly id: string;
  readonly card_id: string | null;
  readonly day: string | null;
}

export function languageOf(row: LanguageRow): Language {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    direction: directionOf(row.code),
    baseLanguage: row.base_language,
    newCardsPerDay: Number(row.new_cards_per_day),
    desiredRetention: Number(row.desired_retention) / 100,
    ignoreMarks: row.ignore_marks === null ? true : Boolean(row.ignore_marks),
    dailyQuestId: row.daily_quest_id,
  };
}

/** Sprache, auf die eine Sprach-Quest verweist; `null` bei anderen Quests oder kaputter Nutzlast. */
export function languageIdOfQuest(quest: { readonly lens: string; readonly payload: string | null }): string | null {
  if (quest.lens !== 'language') {
    return null;
  }
  const parsed = languageQuestV1.safeParse(parseJson(quest.payload));
  return parsed.success ? parsed.data.languageId : null;
}

/** Ist diese Quest die tägliche Quest einer Sprache? Ihre Sprache, sonst `null`. */
export const DAILY_LANGUAGE_OF_QUEST = 'SELECT id FROM languages WHERE daily_quest_id = ?';

/**
 * Angelegte Sprache zu einem erkannten Namen wie „Spanisch“: gleicher Name oder gleiche Hauptsprache im
 * Code, „Spanisch“ findet also auch „Spanisch (Mexiko)“ mit es-MX. Ohne Namen die einzige Sprache.
 * `null`, wenn keine passt oder mehrere passen; dann fragt die Schnellerfassung nach (ADR 0024).
 */
export function languageIdFor(languages: readonly Pick<Language, 'id' | 'name' | 'code'>[], name: string | null): string | null {
  if (name === null) {
    return languages.length === 1 ? languages[0]!.id : null;
  }
  const wanted = name.trim().toLocaleLowerCase('de');
  const byName = languages.filter((language) => language.name.trim().toLocaleLowerCase('de') === wanted);
  if (byName.length > 0) {
    return byName.length === 1 ? byName[0]!.id : null;
  }
  const code = codeForName(name);
  const byCode = code === null ? [] : languages.filter((language) => primaryLanguageOf(language.code) === code);
  return byCode.length === 1 ? byCode[0]!.id : null;
}

function parseJson(text: string | null): unknown {
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Vorlage einer Sprache; fehlt sie noch oder passt sie nicht, die zum Code passende aus dem Konzept. */
export function templateOf(row: { readonly payload: string | null } | undefined, code: string): VocabTemplate {
  const parsed = vocabPayloads.template.current.safeParse(parseJson(row?.payload ?? null));
  return parsed.success ? parsed.data : templateFor(code);
}

export interface EntryRow {
  readonly id: string;
  readonly payload: string | null;
  readonly tags: string | null;
  readonly created_at: string | null;
}

export interface Entry {
  readonly id: string;
  readonly fields: ReadonlyMap<string, string>;
  readonly tags: readonly string[];
}

export function entryOf(row: EntryRow): Entry {
  const parsed = vocabPayloads.entry.current.safeParse(parseJson(row.payload));
  const tags = parseJson(row.tags);
  return {
    id: row.id,
    fields: new Map(parsed.success ? parsed.data.fields.map((field) => [field.key, field.value]) : []),
    tags: Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string') : [],
  };
}

export interface CardRow {
  readonly id: string;
  readonly entry_id: string;
  readonly direction: string;
  readonly created_at: string | null;
}

export interface ReviewRow {
  readonly id: string;
  readonly card_id: string;
  readonly rating: number;
  readonly method: string;
  readonly reviewed_at: string;
}

/** Felder aus dem Formular: getrimmt, leere fallen weg, höchstens 1000 Zeichen je Feld. */
export function entryPayloadOf(template: VocabTemplate, values: Readonly<Record<string, string>>): VocabEntry {
  const fields = template.fields
    .map((field) => ({ key: field.key, value: Array.from((values[field.key] ?? '').trim()).slice(0, 1000).join('') }))
    .filter((field) => field.value !== '');
  return { v: 1, fields };
}

/** Seit ADR 0026 in der Lens, damit Formular und CSV-Import dieselbe Regel nutzen. */
export { tagsOf } from '@shinka/lenses';

/**
 * Legt eine Sprache an, mit Vorlage und täglicher Quest (ADR 0024). Die Quest entsteht zuerst, weil die
 * Sprache auf sie verweist; so kommen beide in dieser Reihenfolge beim Server an.
 */
export async function createLanguage(
  writer: LocalWriter,
  settings: LanguageSettings,
  context: { readonly now: string; readonly timeZone: string; readonly newId: () => string },
): Promise<{ readonly languageId: string; readonly questId: string }> {
  const languageId = context.newId();
  const questId = await writer.insert('quests', {
    title: settings.name,
    lens: 'language',
    status: 'open',
    priority: 0,
    due_on: localDayOf(context.now, context.timeZone),
    recurrence_rule: 'FREQ=DAILY',
    tags: [],
    payload: { v: 1, languageId },
    payload_version: 1,
  });
  await writer.insert(
    'languages',
    {
      name: settings.name,
      code: settings.code,
      base_language: settings.baseLanguage,
      new_cards_per_day: settings.newCardsPerDay,
      desired_retention: settings.desiredRetention,
      ignore_marks: settings.ignoreMarks,
      daily_quest_id: questId,
    },
    { id: languageId },
  );
  await writer.insert('vocab_templates', { language_id: languageId, payload: templateFor(settings.code), payload_version: 1 });
  return { languageId, questId };
}

/** Ändert die Einstellungen; Name und Titel der täglichen Quest bleiben gleich. */
export async function updateLanguage(writer: LocalWriter, language: Language, settings: LanguageSettings): Promise<void> {
  await writer.update('languages', language.id, {
    name: settings.name,
    code: settings.code,
    base_language: settings.baseLanguage,
    new_cards_per_day: settings.newCardsPerDay,
    desired_retention: settings.desiredRetention,
    ignore_marks: settings.ignoreMarks,
  });
  if (language.dailyQuestId !== null && settings.name !== language.name) {
    await writer.update('quests', language.dailyQuestId, { title: settings.name });
  }
}

/** Ein Eintrag mit seinen beiden Karten; vorwärts vom Wort zur Bedeutung, rückwärts zurück. */
export async function addEntry(
  writer: LocalWriter,
  languageId: string,
  templateId: string,
  payload: VocabEntry,
  tags: readonly string[],
): Promise<string> {
  const entryId = await writer.insert('vocab_entries', {
    language_id: languageId,
    template_id: templateId,
    payload,
    payload_version: 1,
    tags,
  });
  await writer.insert('cards', { entry_id: entryId, direction: 'forward' });
  await writer.insert('cards', { entry_id: entryId, direction: 'reverse' });
  return entryId;
}

export async function updateEntry(writer: LocalWriter, entryId: string, payload: VocabEntry, tags: readonly string[]): Promise<void> {
  await writer.update('vocab_entries', entryId, { payload, tags });
}

/** Entfernt einen Eintrag mit seinen Karten; die Bewertungen bleiben im Lernprotokoll. */
export async function removeEntry(writer: LocalWriter, entryId: string, cardIds: readonly string[]): Promise<void> {
  for (const cardId of cardIds) {
    await writer.remove('cards', cardId);
  }
  await writer.remove('vocab_entries', entryId);
}

/**
 * Eine Bewertung: eine Zeile im Lernprotokoll für FSRS und ein Ereignis für die XP (2 LNG, ADR 0008).
 * Beide entstehen auf dem Gerät und kommen auch ohne Netz an, sobald es wieder da ist.
 */
export async function recordReview(
  writer: LocalWriter,
  review: {
    readonly cardId: string;
    readonly rating: ReviewRating;
    readonly method: RecallMethod;
    readonly durationMs: number | null;
  },
  context: { readonly now: string; readonly timeZone: string },
): Promise<string> {
  const localDay = localDayOf(context.now, context.timeZone);
  const duration = review.durationMs === null ? null : Math.min(3_600_000, Math.max(0, Math.round(review.durationMs)));
  const id = await writer.insert('review_logs', {
    card_id: review.cardId,
    rating: review.rating,
    method: review.method,
    reviewed_at: context.now,
    local_day: localDay,
    duration_ms: duration,
  });
  await writer.insert('events', {
    type: 'language.card_reviewed',
    occurred_at: context.now,
    local_day: localDay,
    dedup_key: null,
    payload: { v: 1, cardId: review.cardId, rating: review.rating, method: review.method },
  });
  return id;
}

/**
 * Eine Karte richtig wiedererkannt, per Multiple Choice oder Zuordnen (ADR 0026): ein Ereignis mit
 * 1 LNG, je Karte und Tag einmal. Der Plan der Karte bleibt, sie zählt nur für heute als erledigt.
 * Liefert, ob das Ereignis neu ist.
 */
export async function recordRecognition(
  store: { readonly writer: LocalWriter; readonly database: { getAll<T>(sql: string, parameters?: unknown[]): Promise<T[]> } },
  recognition: { readonly cardId: string; readonly method: RecognitionMethod },
  context: { readonly now: string; readonly timeZone: string },
): Promise<boolean> {
  const day = localDayOf(context.now, context.timeZone);
  const payload = { v: 1 as const, cardId: recognition.cardId as EntityId, day, method: recognition.method };
  const dedupKey = dedupKeyFor('language.card_recognized', payload)!;
  const earlier = await store.database.getAll<{ id: string }>(RECOGNITION_BY_KEY, [dedupKey]);
  if (earlier.length > 0) {
    return false;
  }
  await store.writer.insert('events', {
    type: 'language.card_recognized',
    occurred_at: context.now,
    local_day: day,
    dedup_key: dedupKey,
    payload,
  });
  return true;
}

/** Ist die tägliche Quest heute noch offen? Erst dann hakt das geschaffte Tagespensum sie ab (ADR 0024). */
export function dailyQuestOpen(quest: { readonly status: string; readonly due_on: string | null }, today: string): boolean {
  return quest.status !== 'done' && quest.status !== 'archived' && quest.due_on !== null && quest.due_on <= today;
}
