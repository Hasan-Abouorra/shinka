/**
 * Anpassungen lesen, anlegen und entscheiden (ADR 0033). Alle Schreibvorgänge gehen über den Writer mit
 * Feldstempeln; zwei Geräte, die dieselbe Anpassung entscheiden, gleichen sich je Feld ab (E9).
 */
import type { AnyDomainEvent } from '@shinka/core';
import type { LocalWriter } from '@shinka/sync';
import { HOME_EVENTS, toEvent, type EventRow } from '../home/events';
import {
  adaptationModeOf,
  applyValues,
  candidatesOf,
  groupAdaptations,
  undoPlan,
  type Adaptation,
  type AdaptationRow,
  type Candidate,
  type Change,
  type FieldValue,
  type RuleLanguage,
  type RuleQuest,
  type UndoOutcome,
} from './adapt';

export interface AdaptStore {
  readonly writer: LocalWriter;
  readonly database: { getAll<T>(sql: string, parameters?: unknown[]): Promise<T[]> };
}

export const ADAPTATIONS = 'SELECT id, rule, target, status, title, reason, basis, change, pinned, decided_at FROM adaptations';
export const ADAPTATIONS_OF_TARGET = `${ADAPTATIONS} WHERE target = ?`;

const RULE_QUESTS = 'SELECT id, title, status, recurrence_rule, due_on FROM quests';
const RULE_LANGUAGES = 'SELECT id, name, new_cards_per_day, daily_quest_id FROM languages';
// Karten kennen ihre Sprache über den Eintrag; zwei einfache Abfragen statt eines Joins.
const RULE_CARDS = 'SELECT id, entry_id FROM cards';
const RULE_ENTRIES = 'SELECT id, language_id FROM vocab_entries';

/** Spalten, die eine Anpassung liest, um Rückgängig zu prüfen; `due_at` gehört dazu, weil ein Termin mit Uhrzeit seinen Tag braucht. */
const TARGET_COLUMNS: Readonly<Record<Change['table'], string>> = {
  quests: 'recurrence_rule, due_on, due_at',
  languages: 'new_cards_per_day',
};

export async function loadAdaptations(store: AdaptStore): Promise<Adaptation[]> {
  return groupAdaptations(await store.database.getAll<AdaptationRow>(ADAPTATIONS));
}

export interface RunContext {
  readonly userId: string;
  readonly today: string;
  readonly timeZone: string;
  readonly now: string;
}

/**
 * Ein Durchlauf der Regeln (ADR 0033, Punkt 6): liest alles frisch aus der lokalen Datenbank, damit ein
 * Durchlauf nie mit einem halb geladenen Profil rechnet. Bei „Aus“ passiert nichts; bei „Automatisch mit
 * Hinweis“ greift jede neue Anpassung sofort. Liefert die neuen Einträge.
 */
export async function runAdaptations(store: AdaptStore, context: RunContext): Promise<Candidate[]> {
  const [profile] = await store.database.getAll<{ adaptation_mode: string | null }>('SELECT adaptation_mode FROM profiles WHERE id = ?', [
    context.userId,
  ]);
  const mode = adaptationModeOf(profile?.adaptation_mode);
  if (mode === 'off') {
    return [];
  }
  const [quests, languages, cards, entries, eventRows, adaptations] = await Promise.all([
    store.database.getAll<RuleQuest>(RULE_QUESTS),
    store.database.getAll<RuleLanguage>(RULE_LANGUAGES),
    store.database.getAll<{ id: string; entry_id: string }>(RULE_CARDS),
    store.database.getAll<{ id: string; language_id: string }>(RULE_ENTRIES),
    store.database.getAll<EventRow>(HOME_EVENTS),
    loadAdaptations(store),
  ]);
  const events = eventRows.map((row) => toEvent(row, context.userId)).filter((event): event is AnyDomainEvent => event !== null);
  const languageOfEntry = new Map(entries.map((entry) => [entry.id, entry.language_id]));
  const languageOfCard = new Map<string, string>();
  for (const card of cards) {
    const language = languageOfEntry.get(card.entry_id);
    if (language !== undefined) {
      languageOfCard.set(card.id, language);
    }
  }
  const candidates = candidatesOf({
    today: context.today,
    timeZone: context.timeZone,
    quests,
    languages,
    events,
    languageOfCard,
    adaptations,
  });
  for (const candidate of candidates) {
    // Erst der Eintrag, dann die Wirkung: Scheitert das Schreiben dazwischen, steht die Anpassung im Log und lässt
    // sich zurücknehmen, statt unerklärt zu wirken.
    await store.writer.insert('adaptations', {
      rule: candidate.rule,
      target: candidate.target,
      status: mode === 'hint' ? 'active' : 'suggested',
      title: candidate.title,
      reason: candidate.reason,
      basis: candidate.basis,
      change: candidate.change,
      pinned: false,
      decided_at: mode === 'hint' ? context.now : null,
    });
    if (mode === 'hint') {
      await writeTarget(store, candidate.change.table, candidate.target, applyValues(candidate.change));
    }
  }
  return candidates;
}

async function currentOf(store: AdaptStore, change: Change, target: string): Promise<Record<string, unknown> | null> {
  const rows = await store.database.getAll<Record<string, unknown>>(`SELECT ${TARGET_COLUMNS[change.table]} FROM ${change.table} WHERE id = ?`, [
    target,
  ]);
  return rows[0] ?? null;
}

async function writeTarget(store: AdaptStore, table: Change['table'], target: string, values: Record<string, FieldValue>): Promise<void> {
  if (Object.keys(values).length > 0) {
    await store.writer.update(table, target, values);
  }
}

/** Setzt alle Einträge einer Gruppe (ADR 0033, Punkt 5) auf dieselben Werte. */
async function decide(store: AdaptStore, entry: Adaptation, values: Record<string, unknown>): Promise<void> {
  for (const id of entry.ids) {
    await store.writer.update('adaptations', id, values);
  }
}

export type Decision = 'applied' | 'missing';

/**
 * Übernehmen und Wieder aktivieren (Punkt 10): schreibt die neuen Werte und merkt sich die Werte davor, damit
 * Rückgängig zu dem zurückkehrt, was unmittelbar vorher galt. Gibt es das Ziel nicht mehr, bleibt alles.
 */
export async function applyAdaptation(store: AdaptStore, entry: Adaptation, now: string): Promise<Decision> {
  if (entry.change === null) {
    return 'missing';
  }
  const current = await currentOf(store, entry.change, entry.target);
  if (current === null) {
    return 'missing';
  }
  const fields = Object.fromEntries(
    Object.entries(entry.change.fields).map(([column, { after }]) => [column, { before: (current[column] ?? null) as FieldValue, after }]),
  );
  const change: Change = { table: entry.change.table, fields };
  await writeTarget(store, change.table, entry.target, applyValues(change));
  await decide(store, entry, { status: 'active', decided_at: now, change });
  return 'applied';
}

export async function declineAdaptation(store: AdaptStore, entry: Adaptation, now: string): Promise<void> {
  await decide(store, entry, { status: 'declined', decided_at: now });
}

/**
 * Rückgängig (Punkt 10): alte Werte nur, wo noch die neuen stehen. Was man inzwischen selbst geändert hat,
 * bleibt; der Eintrag merkt sich das als `kept`. Ein zurückgenommener Eintrag ist nicht mehr angeheftet.
 */
export async function undoAdaptation(store: AdaptStore, entry: Adaptation, now: string): Promise<UndoOutcome> {
  let outcome: UndoOutcome = 'restored';
  if (entry.change !== null) {
    const current = await currentOf(store, entry.change, entry.target);
    if (current !== null) {
      const plan = undoPlan(entry.change, current);
      await writeTarget(store, entry.change.table, entry.target, plan.values);
      outcome = plan.outcome;
    }
  }
  await decide(store, entry, {
    status: 'undone',
    decided_at: now,
    pinned: false,
    ...(entry.change === null ? {} : { change: { ...entry.change, kept: outcome === 'kept' } }),
  });
  return outcome;
}

export async function pinAdaptation(store: AdaptStore, entry: Adaptation, pinned: boolean): Promise<void> {
  await decide(store, entry, { pinned });
}

/** „Alle Anpassungen zurücksetzen“ (Punkt 3): nimmt jede aktive zurück, auch angeheftete. */
export async function resetAdaptations(store: AdaptStore, entries: readonly Adaptation[], now: string): Promise<number> {
  const active = entries.filter((entry) => entry.status === 'active');
  for (const entry of active) {
    await undoAdaptation(store, entry, now);
  }
  return active.length;
}
