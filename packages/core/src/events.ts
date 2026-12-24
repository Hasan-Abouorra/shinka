/**
 * Fachliche Ereignisse. Sie werden nur angehängt, nie geändert (ADR 0005).
 *
 * Zwei Schutzschichten verhindern doppeltes Zählen (Anforderung R1):
 * 1. Jede Ereignis-ID entsteht einmal auf dem Gerät. Ein wiederholter Upload
 *    trifft auf dieselbe ID und ändert nichts.
 * 2. Ereignisse, die fachlich nur einmal zählen dürfen, tragen einen fachlichen
 *    Schlüssel (`dedupKey`). Markieren zwei Geräte dieselbe Quest offline als
 *    erledigt, entstehen zwei IDs, aber derselbe Schlüssel: Nur eines zählt.
 */
import { createUuidV7, type EntityId, type EventId, type UserId, type UuidSource } from './ids';
import type { StatId } from './stats';

/** Selbstbewertung einer Karte: Nochmal, Schwer, Gut, Leicht. */
export type ReviewRating = 1 | 2 | 3 | 4;

/** Abruf-Übungen verändern den Wiederholungsplan; Wiedererkennen zählt nur fürs Tagesziel. */
export type RecallMethod = 'flashcard' | 'typing' | 'cloze' | 'listening';

/** Wiedererkennen: Multiple Choice und Zuordnen ändern keine Abstände (Konzept, „Übungsformen“). */
export type RecognitionMethod = 'multiple_choice' | 'matching';

export interface EventPayloads {
  /** `occurrence` ist `once` oder bei Wiederholungen der Termin im Format JJJJ-MM-TT. */
  'quest.completed': {
    readonly v: 1;
    readonly questId: EntityId;
    readonly occurrence: string;
    readonly stat: StatId | null;
    readonly effortMinutes: number;
  };
  'dev.step_completed': { readonly v: 1; readonly questId: EntityId; readonly itemId: EntityId };
  'fitness.set_logged': {
    readonly v: 1;
    readonly questId: EntityId;
    readonly itemId: EntityId;
    readonly reps: number;
    readonly weightKg: number | null;
  };
  'language.card_reviewed': {
    readonly v: 1;
    readonly cardId: EntityId;
    readonly rating: ReviewRating;
    readonly method: RecallMethod;
  };
  /**
   * Eine Karte richtig wiedererkannt (ADR 0026): Sie zählt für heute als erledigt, ihr Plan bleibt.
   * `day` ist der lokale Tag JJJJ-MM-TT; je Karte und Tag zählt ein Ereignis.
   */
  'language.card_recognized': {
    readonly v: 1;
    readonly cardId: EntityId;
    readonly day: string;
    readonly method: RecognitionMethod;
  };
  'knowledge.insight_captured': { readonly v: 1; readonly questId: EntityId; readonly noteId: EntityId };
  'focus.session_completed': { readonly v: 1; readonly questId: EntityId | null; readonly minutes: number };
  /**
   * Rasttag eingetragen (`rest: true`) oder zurückgenommen (`rest: false`), für den lokalen Tag `day`
   * JJJJ-MM-TT (ADR 0027). Je Tag gilt die zuletzt eingetragene Änderung; XP gibt es keine.
   */
  'rhythm.rest_day_set': { readonly v: 1; readonly day: string; readonly rest: boolean };
}

export type EventType = keyof EventPayloads;

export const EVENT_TYPES = [
  'quest.completed',
  'dev.step_completed',
  'fitness.set_logged',
  'language.card_reviewed',
  'language.card_recognized',
  'knowledge.insight_captured',
  'focus.session_completed',
  'rhythm.rest_day_set',
] as const satisfies readonly EventType[];

export interface DomainEvent<T extends EventType = EventType> {
  readonly id: EventId;
  readonly userId: UserId;
  readonly type: T;
  /** ISO-8601 mit Zeitzone, Uhrzeit des Geräts. */
  readonly occurredAt: string;
  /** Kalendertag JJJJ-MM-TT in der Zeitzone des Nutzers; Grundlage für Tagesregeln. */
  readonly localDay: string;
  /** Fachlicher Schlüssel für Ereignisse, die nur einmal zählen dürfen, sonst `null`. */
  readonly dedupKey: string | null;
  readonly payload: EventPayloads[T];
}

/** Vereinigung aller Ereignisse, damit `switch (event.type)` den Payload eingrenzt. */
export type AnyDomainEvent = { [K in EventType]: DomainEvent<K> }[EventType];

/**
 * Für jeden Typ steht hier, ob und wie er dedupliziert wird. `null` heißt: jedes
 * Ereignis zählt. Platzhalter in geschweiften Klammern sind Felder der Nutzlast.
 * Der Server bildet den Schlüssel mit denselben Vorlagen nach und lehnt Ereignisse
 * mit abweichendem Schlüssel ab (`contracts/generated/dedup-keys.properties`).
 */
export const DEDUP_KEY_TEMPLATES: { readonly [K in EventType]: string | null } = {
  'quest.completed': 'quest.completed:{questId}:{occurrence}',
  'dev.step_completed': 'dev.step_completed:{itemId}',
  'fitness.set_logged': 'fitness.set_logged:{itemId}',
  // Zwei Bewertungen derselben Karte sind zwei echte Wiederholungen.
  'language.card_reviewed': null,
  // Wiedererkennen zählt je Karte einmal am Tag, auch wenn zwei Geräte es melden.
  'language.card_recognized': 'language.card_recognized:{cardId}:{day}',
  'knowledge.insight_captured': 'knowledge.insight_captured:{noteId}',
  'focus.session_completed': null,
  // Eintragen und Zurücknehmen wechseln sich ab; je Tag gilt die letzte Änderung (ADR 0027).
  'rhythm.rest_day_set': null,
};

const PLACEHOLDER = /\{(\w+)\}/g;

export function dedupKeyFor<T extends EventType>(type: T, payload: EventPayloads[T]): string | null {
  const template = DEDUP_KEY_TEMPLATES[type];
  if (template === null) {
    return null;
  }
  return template.replace(PLACEHOLDER, (_match, field: string) => {
    const value = (payload as unknown as Record<string, unknown>)[field];
    // Nur Text: Zahlen schreiben JavaScript und Java verschieden (5 gegenüber 5.0).
    if (typeof value !== 'string' || value === '') {
      throw new TypeError(`${type}: Feld ${field} fehlt oder ist kein Text für den fachlichen Schlüssel`);
    }
    return value;
  });
}

/** Platzhalter einer Vorlage, etwa `questId` und `occurrence`. */
export function dedupKeyFields(template: string): string[] {
  return [...template.matchAll(PLACEHOLDER)].map((match) => match[1] as string);
}

/** Stabile Textform der Vorlagen für Java; Typen ohne Schlüssel haben einen leeren Wert. */
export function dedupKeyTemplatesAsProperties(): string {
  const lines = Object.entries(DEDUP_KEY_TEMPLATES)
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([type, template]) => `${type}=${template ?? ''}`);
  return ['# Generiert aus packages/core/src/events.ts. Nicht von Hand ändern.', ...lines, ''].join('\n');
}

const LOCAL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function isLocalDay(value: string): boolean {
  const match = LOCAL_DAY.exec(value);
  if (match === null) {
    return false;
  }
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isIsoInstant(value: string): boolean {
  return ISO_INSTANT.test(value) && !Number.isNaN(Date.parse(value));
}

export interface NewEvent<T extends EventType> {
  readonly type: T;
  readonly userId: UserId;
  readonly occurredAt: string;
  readonly localDay: string;
  readonly payload: EventPayloads[T];
}

/** Erzeugt ein Ereignis mit neuer ID und dem fachlichen Schlüssel aus `DEDUP_RULES`. */
export function createEvent<T extends EventType>(input: NewEvent<T>, ids: UuidSource): DomainEvent<T> {
  if (!isIsoInstant(input.occurredAt)) {
    throw new TypeError(`occurredAt ist kein ISO-Zeitpunkt mit Zeitzone: ${input.occurredAt}`);
  }
  if (!isLocalDay(input.localDay)) {
    throw new TypeError(`localDay ist kein gültiger Tag JJJJ-MM-TT: ${input.localDay}`);
  }
  return {
    id: createUuidV7<'event'>(ids),
    userId: input.userId,
    type: input.type,
    occurredAt: input.occurredAt,
    localDay: input.localDay,
    dedupKey: dedupKeyFor(input.type, input.payload),
    payload: input.payload,
  };
}

/** Feste Reihenfolge: Zeitpunkt, bei Gleichstand die ID. Jedes Gerät rechnet so dasselbe. */
export function compareEvents(a: DomainEvent, b: DomainEvent): number {
  const byTime = Date.parse(a.occurredAt) - Date.parse(b.occurredAt);
  if (byTime !== 0) {
    return byTime;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export interface DedupResult<E extends DomainEvent> {
  /** In fester Reihenfolge, jedes Ereignis höchstens einmal. */
  readonly kept: readonly E[];
  /** Doppelte IDs oder bereits belegte fachliche Schlüssel. */
  readonly duplicates: readonly E[];
}

/**
 * Entfernt doppelte Ereignisse. Bis zum nächsten Sync zählt lokal das früheste
 * Ereignis eines Schlüssels; danach gilt der Stand des Servers.
 */
export function dedupeEvents<E extends DomainEvent>(events: readonly E[]): DedupResult<E> {
  const ordered = [...events].sort(compareEvents);
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const kept: E[] = [];
  const duplicates: E[] = [];

  for (const event of ordered) {
    const duplicateId = seenIds.has(event.id);
    const duplicateKey = event.dedupKey !== null && seenKeys.has(event.dedupKey);
    if (duplicateId || duplicateKey) {
      duplicates.push(event);
      continue;
    }
    seenIds.add(event.id);
    if (event.dedupKey !== null) {
      seenKeys.add(event.dedupKey);
    }
    kept.push(event);
  }
  return { kept, duplicates };
}
