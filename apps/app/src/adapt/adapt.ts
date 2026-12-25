/**
 * Anpassungen (Roadmap-Schritt 8, Teil 5; ADR 0033): Regeln aus Signal, Bedingung, Wirkung und Erklärtext, das
 * Zusammenfassen gleicher Einträge und die Wirkung samt Rückgängig. Rein und ohne React, damit Vitest es prüft.
 */
import { dedupeEvents, isUuidV7, localDayOf, timestampOfUuidV7, type AnyDomainEvent } from '@shinka/core';
import { addDays, weekdayOf } from '@shinka/lenses';
import { instantOf } from '../home/episode';
import { mondayOf } from '../home/week';

export type AdaptationMode = 'suggest' | 'hint' | 'off';
export const ADAPTATION_MODES: readonly AdaptationMode[] = ['suggest', 'hint', 'off'];
/** „Nur vorschlagen“, weil das Konzept Anpassungen zuerst vorschlägt (ADR 0033, Punkt 2). */
export const DEFAULT_ADAPTATION_MODE: AdaptationMode = 'suggest';

export function adaptationModeOf(raw: unknown): AdaptationMode {
  return typeof raw === 'string' && (ADAPTATION_MODES as readonly string[]).includes(raw) ? (raw as AdaptationMode) : DEFAULT_ADAPTATION_MODE;
}

export type AdaptationStatus = 'suggested' | 'active' | 'declined' | 'undone';

/**
 * Entscheidungen zu Herausforderungen stehen in derselben Tabelle, mit Regeln, die so beginnen (ADR 0034, Punkt 4).
 * Anpassungs-Log, Markierung und Zurücksetzen lassen sie aus.
 */
export function isChallengeRule(rule: string): boolean {
  return rule.startsWith('challenge.');
}
export type RuleId = 'quest.recurring_pattern' | 'language.daily_goal';

export type FieldValue = string | number | null;

/** Was eine Anpassung ändert: je Feld der alte und der neue Wert, damit sie sich zurücknehmen lässt. */
export interface Change {
  readonly table: 'quests' | 'languages';
  readonly fields: Readonly<Record<string, { readonly before: FieldValue; readonly after: FieldValue }>>;
  /** Nach Rückgängig: Mindestens ein Feld hatte man inzwischen selbst geändert; es blieb (ADR 0033, Punkt 10). */
  readonly kept?: boolean;
}

export interface Candidate {
  readonly rule: RuleId;
  readonly target: string;
  readonly title: string;
  readonly reason: string;
  readonly basis: Readonly<Record<string, number>>;
  readonly change: Change;
}

export interface AdaptationRow {
  readonly id: string;
  readonly rule: string;
  readonly target: string;
  readonly status: string;
  readonly title: string;
  readonly reason: string;
  readonly basis: string | null;
  readonly change: string | null;
  readonly pinned: number | boolean | null;
  readonly decided_at: string | null;
}

export interface Adaptation {
  /** Der Eintrag der Gruppe, den das Log zeigt: die jüngste Entscheidung, sonst der neueste Vorschlag. */
  readonly id: string;
  /** Alle Einträge mit gleicher Regel und gleichem Ziel; eine Entscheidung gilt für alle (ADR 0033, Punkt 5). */
  readonly ids: readonly string[];
  readonly rule: string;
  readonly target: string;
  readonly status: AdaptationStatus;
  readonly title: string;
  readonly reason: string;
  readonly basis: Readonly<Record<string, number>>;
  readonly change: Change | null;
  /** Die gespeicherte Änderung, wie sie ist; Herausforderungen legen hier ihre Quest ab (ADR 0034, Punkt 4). */
  readonly details: Readonly<Record<string, unknown>>;
  readonly pinned: boolean;
  /** Wann entschieden, als ISO-Zeitpunkt; PowerSync liefert Zeitstempel mit Leerzeichen statt „T“. */
  readonly decidedAt: string | null;
  /** Anlegen aus der UUIDv7, wie auf dem Gerät. */
  readonly createdAt: number;
}

function json(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null') as unknown;
  } catch {
    return null;
  }
}

function changeOf(raw: string | null): Change | null {
  const value = json(raw) as { table?: unknown; fields?: unknown } | null;
  if (value === null || (value.table !== 'quests' && value.table !== 'languages') || typeof value.fields !== 'object' || value.fields === null) {
    return null;
  }
  return value as Change;
}

function objectOf(raw: string | null): Record<string, unknown> {
  const value = json(raw);
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function basisOf(raw: string | null): Record<string, number> {
  const value = json(raw);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
}

const STATUSES: readonly AdaptationStatus[] = ['suggested', 'active', 'declined', 'undone'];

function createdAtOf(id: string): number {
  return isUuidV7(id) ? timestampOfUuidV7(id) : 0;
}

function decidedMillis(row: AdaptationRow): number {
  const instant = row.decided_at === null ? null : instantOf(row.decided_at);
  return instant === null ? 0 : Date.parse(instant);
}

/**
 * Einträge mit gleicher Regel und gleichem Ziel als einer (ADR 0033, Punkt 5). Vorn steht die jüngste
 * Entscheidung, sonst der neueste Vorschlag: Hat ein Gerät entschieden, bevor der doppelte Vorschlag des
 * anderen ankam, bleibt die Entscheidung sichtbar. Das Log zeigt die neuesten Einträge zuerst.
 */
export function groupAdaptations(rows: readonly AdaptationRow[]): Adaptation[] {
  const groups = new Map<string, AdaptationRow[]>();
  for (const row of rows) {
    const key = `${row.rule}\u0000${row.target}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .map((group) => {
      const sorted = [...group].sort(
        (a, b) => decidedMillis(b) - decidedMillis(a) || createdAtOf(b.id) - createdAtOf(a.id) || (a.id < b.id ? 1 : -1),
      );
      const head = sorted[0]!;
      return {
        id: head.id,
        ids: sorted.map((row) => row.id),
        rule: head.rule,
        target: head.target,
        status: (STATUSES as readonly string[]).includes(head.status) ? (head.status as AdaptationStatus) : 'suggested',
        title: head.title,
        reason: head.reason,
        basis: basisOf(head.basis),
        change: changeOf(head.change),
        details: objectOf(head.change),
        pinned: sorted.some((row) => Boolean(row.pinned)),
        decidedAt: head.decided_at === null ? null : instantOf(head.decided_at),
        createdAt: createdAtOf(head.id),
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}

export interface RuleQuest {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly recurrence_rule: string | null;
  readonly due_on: string | null;
}

export interface RuleLanguage {
  readonly id: string;
  readonly name: string;
  readonly new_cards_per_day: number;
  readonly daily_quest_id: string | null;
}

export interface RuleInput {
  readonly today: string;
  readonly timeZone: string;
  readonly quests: readonly RuleQuest[];
  readonly languages: readonly RuleLanguage[];
  readonly events: readonly AnyDomainEvent[];
  /** Karte → Sprache, für Bewertungen. */
  readonly languageOfCard: ReadonlyMap<string, string>;
  readonly adaptations: readonly Adaptation[];
}

/** Eine Anpassung setzt mindestens 14 Tage Daten voraus (ADR 0033, Punkt 6). */
export const MIN_DATA_DAYS = 14;
/** So lange schlägt eine Regel nach einem „Ablehnen“ für dasselbe Ziel nichts vor (Punkt 9). */
export const DECLINED_PAUSE_DAYS = 30;

function dayOfMillis(ms: number, timeZone: string): string {
  return localDayOf(new Date(ms).toISOString(), timeZone);
}

/** Erster Tag mit Daten: das früheste Ereignis oder das früheste Anlegen einer Quest. */
export function firstDataDay(input: Pick<RuleInput, 'events' | 'quests' | 'timeZone'>): string | null {
  const days = [
    ...input.events.map((event) => event.localDay),
    ...input.quests.filter((quest) => isUuidV7(quest.id)).map((quest) => dayOfMillis(timestampOfUuidV7(quest.id), input.timeZone)),
  ].sort();
  return days[0] ?? null;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
/** Erledigte und archivierte Quests wiederholt die Regel nicht. */
const CLOSED: ReadonlySet<string> = new Set(['done', 'archived']);

function normalizedTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
}

/**
 * Wiederholte Muster (ADR 0033, Punkt 7): dieselbe Quest in mindestens drei der letzten vier Wochen neu angelegt
 * und ohne Wiederholung. Die jüngste offene wird wöchentlich, am Wochentag ihres Termins oder ihres Anlegens.
 */
export function recurringPatternCandidates(input: RuleInput): Candidate[] {
  const thisMonday = mondayOf(input.today);
  const firstMonday = addDays(thisMonday, -21);
  const groups = new Map<string, RuleQuest[]>();
  for (const quest of input.quests) {
    if (!isUuidV7(quest.id)) {
      continue;
    }
    const key = normalizedTitle(quest.title);
    groups.set(key, [...(groups.get(key) ?? []), quest]);
  }
  const candidates: Candidate[] = [];
  for (const group of groups.values()) {
    if (group.some((quest) => quest.recurrence_rule !== null && quest.recurrence_rule !== '')) {
      continue;
    }
    const created = group.map((quest) => ({ quest, day: dayOfMillis(timestampOfUuidV7(quest.id), input.timeZone) }));
    const recent = created.filter(({ day }) => day >= firstMonday && day <= input.today);
    const weeks = new Set(recent.map(({ day }) => mondayOf(day)));
    if (weeks.size < 3) {
      continue;
    }
    const open = created
      .filter(({ quest }) => !CLOSED.has(quest.status))
      .sort((a, b) => timestampOfUuidV7(b.quest.id) - timestampOfUuidV7(a.quest.id));
    const youngest = open[0];
    if (youngest === undefined) {
      continue;
    }
    const anchor = youngest.quest.due_on ?? youngest.day;
    const weekday = WEEKDAYS[weekdayOf(anchor)]!;
    const fields: Record<string, { before: FieldValue; after: FieldValue }> = {
      recurrence_rule: { before: youngest.quest.recurrence_rule, after: `FREQ=WEEKLY;BYDAY=${weekday}` },
    };
    if (youngest.quest.due_on === null) {
      // Ohne Termin beginnt die Wiederholung am nächsten passenden Tag, heute eingeschlossen, wie bei
      // „jeden Montag“ in der Schnellerfassung.
      const offset = (weekdayOf(anchor) - weekdayOf(input.today) + 7) % 7;
      fields.due_on = { before: null, after: addDays(input.today, offset) };
    }
    const title = youngest.quest.title.trim();
    candidates.push({
      rule: 'quest.recurring_pattern',
      target: youngest.quest.id,
      title: `„${title}“ jede Woche wiederholen`,
      reason: `Du hast „${title}“ in ${weeks.size} der letzten vier Wochen neu angelegt.`,
      basis: { weeks: weeks.size, created: recent.length },
      change: { table: 'quests', fields },
    });
  }
  return candidates;
}

function countWord(count: number): string {
  return count === 0 ? 'nie' : count === 1 ? 'einmal' : count === 2 ? 'zweimal' : `${count}-mal`;
}

/**
 * Zielerreichung einer Sprache (ADR 0033, Punkt 8): in den sieben Tagen bis gestern an mindestens fünf Tagen
 * geübt, die tägliche Quest aber höchstens zweimal erledigt. Vorschlag: neue Karten auf zwei Drittel senken.
 */
export function dailyGoalCandidates(input: RuleInput): Candidate[] {
  const from = addDays(input.today, -7);
  const to = addDays(input.today, -1);
  const practiced = new Map<string, Set<string>>();
  const completed = new Map<string, Set<string>>();
  for (const event of dedupeEvents(input.events).kept) {
    if (event.localDay < from || event.localDay > to) {
      continue;
    }
    if (event.type === 'language.card_reviewed' || event.type === 'language.card_recognized') {
      const language = input.languageOfCard.get(event.payload.cardId);
      if (language !== undefined) {
        practiced.set(language, (practiced.get(language) ?? new Set()).add(event.localDay));
      }
    } else if (event.type === 'quest.completed') {
      completed.set(event.payload.questId, (completed.get(event.payload.questId) ?? new Set()).add(event.localDay));
    }
  }
  const candidates: Candidate[] = [];
  for (const language of input.languages) {
    const perDay = Number(language.new_cards_per_day);
    if (!Number.isInteger(perDay) || perDay < 2 || language.daily_quest_id === null) {
      continue;
    }
    const practicedDays = practiced.get(language.id)?.size ?? 0;
    const goalDays = completed.get(language.daily_quest_id)?.size ?? 0;
    if (practicedDays < 5 || goalDays > 2) {
      continue;
    }
    const after = Math.max(1, Math.round((perDay * 2) / 3));
    if (after === perDay) {
      continue;
    }
    candidates.push({
      rule: 'language.daily_goal',
      target: language.id,
      title: `${language.name}: ${after} statt ${perDay} neue Karten am Tag`,
      reason: `An ${practicedDays} der letzten sieben Tage geübt, das Tagesziel aber ${countWord(goalDays)} erreicht.`,
      basis: { practicedDays, goalDays, before: perDay },
      change: { table: 'languages', fields: { new_cards_per_day: { before: perDay, after } } },
    });
  }
  return candidates;
}

/**
 * Was die Regeln heute vorschlagen, nach den Leitplanken (ADR 0033, Punkte 6 und 9): erst ab 14 Tagen Daten;
 * kein Ziel mit angehefteter Anpassung; nichts, was schon vorgeschlagen, aktiv oder zurückgenommen ist; nach
 * einem „Ablehnen“ 30 Tage Pause.
 */
export function candidatesOf(input: RuleInput): Candidate[] {
  const first = firstDataDay(input);
  if (first === null || daysBetween(first, input.today) + 1 < MIN_DATA_DAYS) {
    return [];
  }
  const pinnedTargets = new Set(input.adaptations.filter((entry) => entry.pinned).map((entry) => entry.target));
  const known = new Map(input.adaptations.map((entry) => [`${entry.rule}\u0000${entry.target}`, entry]));
  return [...recurringPatternCandidates(input), ...dailyGoalCandidates(input)].filter((candidate) => {
    if (pinnedTargets.has(candidate.target)) {
      return false;
    }
    const earlier = known.get(`${candidate.rule}\u0000${candidate.target}`);
    if (earlier === undefined) {
      return true;
    }
    if (earlier.status !== 'declined') {
      return false;
    }
    const decided = earlier.decidedAt === null ? null : localDayOf(earlier.decidedAt, input.timeZone);
    return decided !== null && daysBetween(decided, input.today) >= DECLINED_PAUSE_DAYS;
  });
}

export type UndoOutcome = 'restored' | 'kept';

/**
 * Rückgängig (ADR 0033, Punkt 10): Felder, die noch den neuen Wert haben, bekommen den alten zurück. Hat jemand
 * ein Feld inzwischen anders gesetzt, bleibt es; dann heißt das Ergebnis `kept`.
 */
export function undoPlan(change: Change, current: Readonly<Record<string, unknown>>): { values: Record<string, FieldValue>; outcome: UndoOutcome } {
  const values: Record<string, FieldValue> = {};
  let kept = false;
  for (const [column, { before, after }] of Object.entries(change.fields)) {
    // Ein Termin mit Uhrzeit braucht seinen Tag (V1, `quests_due_shape`); hat man eine Uhrzeit ergänzt, bleibt der Tag.
    const timed = change.table === 'quests' && column === 'due_on' && before === null && !same(current.due_at, null);
    if (same(current[column], after) && !timed) {
      values[column] = before;
    } else {
      kept = true;
    }
  }
  return { values, outcome: kept ? 'kept' : 'restored' };
}

/** Neue Werte einer Anpassung, für Übernehmen und Wieder aktivieren. */
export function applyValues(change: Change): Record<string, FieldValue> {
  return Object.fromEntries(Object.entries(change.fields).map(([column, { after }]) => [column, after]));
}

function same(value: unknown, expected: FieldValue): boolean {
  if (expected === null) {
    return value === null || value === undefined || value === '';
  }
  return String(value) === String(expected);
}

/** „vor 3 Tagen“, „heute“, „gestern“ für das Log. */
export function whenLabel(createdAt: number, today: string, timeZone: string): string {
  if (createdAt === 0) {
    return '';
  }
  const days = daysBetween(dayOfMillis(createdAt, timeZone), today);
  return days <= 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen`;
}

/** Status für das Log, etwa „aktiv, angeheftet“. */
export function statusLabel(entry: Pick<Adaptation, 'status' | 'pinned'>): string {
  switch (entry.status) {
    case 'suggested':
      return 'vorgeschlagen';
    case 'active':
      return entry.pinned ? 'aktiv, angeheftet' : 'aktiv';
    case 'declined':
      return 'abgelehnt';
    case 'undone':
      return 'zurückgenommen';
  }
}

/** Datenbasis in Worten, etwa „In 3 von 4 Wochen angelegt, zusammen 4-mal.“ */
export function basisLabel(entry: Pick<Adaptation, 'rule' | 'basis'>): string | null {
  const { basis } = entry;
  if (entry.rule === 'quest.recurring_pattern' && typeof basis.weeks === 'number' && typeof basis.created === 'number') {
    return `Datenbasis: in ${basis.weeks} von 4 Wochen angelegt, zusammen ${basis.created}-mal.`;
  }
  if (entry.rule === 'language.daily_goal' && typeof basis.practicedDays === 'number' && typeof basis.goalDays === 'number') {
    return `Datenbasis: ${basis.practicedDays} Tage mit Übungen, ${basis.goalDays} mit erreichtem Tagesziel in den letzten sieben Tagen.`;
  }
  return null;
}
