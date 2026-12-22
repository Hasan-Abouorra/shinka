/**
 * Quests anlegen und abhaken, ohne UI und ohne Datenbank (ADR 0020). Die App schreibt, was diese
 * Funktionen liefern: eine neue Quest mit Lens-Nutzlast und Elementen aus der Schnellerfassung,
 * beim Abhaken das Ereignis `quest.completed` und die Änderung an der Quest.
 */
import {
  dedupKeyFor,
  dueFromColumns,
  dueOf,
  dueToColumns,
  localDayOf,
  nextOccurrence,
  type DueColumns,
  type EntityId,
  type EventPayloads,
} from '@shinka/core';
import { itemPayloads, LENSES, questPayloads, type ItemKind, type LensId } from './catalog';
import type { CaptureResult } from './capture';
import { sourceTitleOf, type KnowledgeCaptureDetails } from './lenses/knowledge';
import type { LanguageCaptureDetails } from './lenses/language';

/** Höchstlänge eines Titels, wie in `quests.title`. */
export const MAX_TITLE_LENGTH = 200;
/** Mehr Sätze plant die Schnellerfassung nicht; „100x5“ ist eher ein Tippfehler. */
export const MAX_CAPTURED_SETS = 20;

/**
 * Lenses, für die die App Quests anlegt. Eine Sprach-Quest braucht eine angelegte Sprache (ADR 0024);
 * fehlt sie, führt die Schnellerfassung zum Formular „Sprache anlegen“ ({@link QuestDraft.languageNeeded}).
 */
export const CREATABLE_LENSES = ['dev', 'fitness', 'language', 'knowledge', 'ritual', 'general'] as const satisfies readonly LensId[];
export type CreatableLens = (typeof CREATABLE_LENSES)[number];

export function isCreatableLens(lens: LensId): lens is CreatableLens {
  return (CREATABLE_LENSES as readonly LensId[]).includes(lens);
}

export interface DraftItem {
  readonly kind: ItemKind;
  readonly payload: { readonly v: number } & Readonly<Record<string, unknown>>;
}

/** Was aus einer Eingabe der Schnellerfassung als Quest entsteht. */
export interface QuestDraft {
  readonly title: string;
  readonly lens: CreatableLens;
  /** Die erkannte oder gewählte Lens, wenn sie noch keine Quests anlegen kann. */
  readonly pendingLens: LensId | null;
  /**
   * Bei einer Sprach-Quest ohne passende angelegte Sprache: der erkannte Name und das Tagespensum aus
   * dem Text, mit denen die App das Formular „Sprache anlegen“ vorausfüllt (ADR 0024).
   */
  readonly languageNeeded: { readonly name: string | null; readonly cardsPerDay: number | null } | null;
  readonly priority: 0 | 1 | 2 | 3;
  /** Tag und Uhrzeit; die App macht daraus mit der Zone des Profils Spalten (ADR 0014). */
  readonly due: { readonly day: string; readonly time: string | null } | null;
  readonly recurrence: string | null;
  readonly payload: { readonly v: number } & Readonly<Record<string, unknown>>;
  /** Eigene Zeilen in `quest_items`, etwa die Übung aus „Bankdrücken 4x8 mit 80 kg“. */
  readonly items: readonly DraftItem[];
  /** Ob Titel und Nutzlast so angelegt werden können; sonst fehlt meist der Titel. */
  readonly valid: boolean;
}

function clamp(value: number | null, min: number, max: number): number | undefined {
  if (value === null || !Number.isFinite(value)) {
    return undefined;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Kürzt auf höchstens `max` Zeichen, ohne ein Zeichen aus zwei Code-Einheiten zu zerteilen. */
function truncate(text: string, max: number): string {
  return Array.from(text).slice(0, max).join('').trim();
}

function withoutUndefined(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function payloadFor(lens: CreatableLens, result: CaptureResult, title: string, languageId: string | null): Record<string, unknown> {
  const details = result.details as unknown as Record<string, unknown>;
  const text = (key: string): string | undefined => {
    const value = details[key];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  switch (lens) {
    case 'dev':
      return withoutUndefined({ v: 1, branch: text('branch'), pullRequestUrl: text('pullRequestUrl') });
    case 'fitness':
      return withoutUndefined({ v: 1, plannedDurationMinutes: clamp(result.durationMinutes, 1, 600) });
    case 'language':
      return { v: 1, languageId };
    case 'knowledge':
      return { v: 1, researchQuestion: truncate(title, 300) };
    case 'ritual':
      return withoutUndefined({ v: 1, practice: text('practice') ?? 'routine', plannedMinutes: clamp(result.durationMinutes, 1, 240) });
    case 'general':
      return { v: 1 };
  }
}

/**
 * Erkennt die Schnellerfassung bei einer Wissens-Quest die Art einer Quelle, legt sie die Quelle mit
 * an, mit Seitenzahl, wenn eine genannt ist (ADR 0025): „Buch Clean Code lesen 450 Seiten“.
 */
function knowledgeItemsFor(result: CaptureResult, title: string): DraftItem[] {
  const details = result.details as unknown as KnowledgeCaptureDetails;
  if (details.sourceType === null || details.sourceType === undefined) {
    return [];
  }
  const sourceTitle = truncate(sourceTitleOf(title), 300);
  if (sourceTitle === '') {
    return [];
  }
  return [
    {
      kind: 'source' as ItemKind,
      payload: withoutUndefined({
        v: 2,
        title: sourceTitle,
        sourceType: details.sourceType,
        pagesTotal: clamp(details.pages, 1, 100_000),
      }) as DraftItem['payload'],
    },
  ];
}

function itemsFor(lens: CreatableLens, result: CaptureResult, title: string): DraftItem[] {
  if (lens === 'knowledge') {
    return knowledgeItemsFor(result, title);
  }
  if (lens !== 'fitness') {
    return [];
  }
  const details = result.details as unknown as {
    exercise?: string | null;
    sets?: number | null;
    reps?: number | null;
    weightKg?: number | null;
  };
  const sets = details.sets ?? null;
  const reps = details.reps ?? null;
  if (sets === null || reps === null || sets < 1 || reps < 1) {
    return [];
  }
  const name = truncate(details.exercise ?? title, 80);
  if (name === '') {
    return [];
  }
  const weightKg = details.weightKg ?? null;
  // Seit Schritt 5 eine Übung des Plans; die Sätze entstehen erst beim Training (ADR 0022).
  return [
    {
      kind: 'exercise' as ItemKind,
      payload: {
        v: 1,
        name,
        sets: Math.min(sets, MAX_CAPTURED_SETS),
        reps: Math.min(reps, 1000),
        weightKg: weightKg === null ? null : Math.min(weightKg, 1000),
      },
    },
  ];
}

/** Angelegte Sprachen, unter denen die Schnellerfassung eine Sprach-Quest einordnet. */
export interface DraftContext {
  /**
   * ID der angelegten Sprache zu einem erkannten Namen; bei `null` (kein Name im Text) die einzige
   * angelegte Sprache. `null`, wenn es keine passende gibt oder die Wahl nicht eindeutig ist.
   */
  readonly languageIdFor?: (name: string | null) => string | null;
}

/**
 * Macht aus dem Ergebnis der Typerkennung eine neue Quest. `title` ersetzt den erkannten Titel,
 * wenn der Nutzer ihn geändert hat. Nutzlast und Elemente prüft sie gegen die Schemas der Lens.
 */
export function questDraft(result: CaptureResult, title: string = result.title, context: DraftContext = {}): QuestDraft {
  const finalTitle = truncate(title, MAX_TITLE_LENGTH);
  const language = result.lens === 'language' ? (result.details as unknown as LanguageCaptureDetails) : null;
  const languageId = language === null ? null : (context.languageIdFor?.(language.language) ?? null);
  const lens = isCreatableLens(result.lens) && (result.lens !== 'language' || languageId !== null) ? result.lens : 'general';
  const payload = payloadFor(lens, result, finalTitle, languageId);
  const items = itemsFor(lens, result, finalTitle);
  // Was die Schemas ablehnen, legt auch der Server nicht an. Optionale Angaben fallen dann weg.
  const checked = questPayloads[lens].current.safeParse(payload).success ? payload : { v: 1 };
  const valid = finalTitle !== '' && questPayloads[lens].current.safeParse(checked).success;
  return {
    title: finalTitle,
    lens,
    pendingLens: lens === result.lens ? null : result.lens,
    languageNeeded:
      language !== null && languageId === null ? { name: language.language, cardsPerDay: language.cards } : null,
    priority: result.priority,
    due: result.due,
    recurrence: result.recurrence,
    payload: checked as QuestDraft['payload'],
    items: items.filter((item) => itemPayloads[item.kind].current.safeParse(item.payload).success),
    valid,
  };
}

/** Was die App aus einer Zeile von `quests` zum Abhaken braucht. */
export interface CompletableQuest extends DueColumns {
  readonly id: string;
  readonly lens: string;
  readonly payload: unknown;
  readonly recurrence_rule: string | null;
}

export interface CompletionContext {
  /** Jetzt als ISO-Zeitpunkt. */
  readonly now: string;
  /** Zone des Profils; aus ihr ergeben sich Tag des Ereignisses und neue Termine. */
  readonly timeZone: string;
}

export interface Completion {
  readonly event: {
    readonly type: 'quest.completed';
    readonly occurredAt: string;
    readonly localDay: string;
    readonly dedupKey: string;
    readonly payload: EventPayloads['quest.completed'];
  };
  /** Einmalige Quests sind danach erledigt; wiederkehrende springen zum nächsten Termin. */
  readonly changes: { readonly status: 'done' } | DueColumns;
}

/**
 * Geplanter Aufwand in Minuten für die XP-Regel: bisher haben ihn nur Fitness und Rituale.
 * Andere Quests bringen ohne Angabe die Basis (ADR 0020).
 */
export function plannedMinutesOf(lens: string, payload: unknown): number {
  const values = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  const value = lens === 'fitness' ? values.plannedDurationMinutes : lens === 'ritual' ? values.plannedMinutes : undefined;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? Math.min(value, 1440) : 0;
}

function timeOf(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(instant));
}

function isRecurringQuest(quest: Pick<CompletableQuest, 'recurrence_rule'>): boolean {
  return quest.recurrence_rule !== null && quest.recurrence_rule !== '';
}

/**
 * Termin, zu dem Abhaken und Training gehören: bei wiederkehrenden Quests der fällige Termin, sonst
 * `once`. Nach dem Abhaken springt eine wiederkehrende Quest weiter, und die nächste Einheit beginnt
 * leer (ADR 0020, 0022). `today` gilt nur, wenn eine wiederkehrende Quest keinen Tag hat.
 */
export function occurrenceOf(quest: Pick<CompletableQuest, 'recurrence_rule' | 'due_on'>, today: string): string {
  return isRecurringQuest(quest) ? (quest.due_on ?? today) : 'once';
}

/**
 * Hakt eine Quest ab (ADR 0005, 0020). Das Ereignis trägt bei einmaligen Quests `once`, bei
 * wiederkehrenden den erledigten Termin; so zählt jeder Termin genau einmal, auch wenn zwei Geräte
 * ihn offline abhaken. Verpasste Termine überspringt der nächste Termin.
 */
export function completeQuest(quest: CompletableQuest, context: CompletionContext): Completion {
  const today = localDayOf(context.now, context.timeZone);
  const lens = Object.prototype.hasOwnProperty.call(LENSES, quest.lens) ? (quest.lens as LensId) : null;
  const recurring = isRecurringQuest(quest);
  const occurrence = occurrenceOf(quest, today);
  const payload: EventPayloads['quest.completed'] = {
    v: 1,
    questId: quest.id as EntityId,
    occurrence,
    stat: lens === null ? null : LENSES[lens].stat,
    effortMinutes: plannedMinutesOf(quest.lens, quest.payload),
  };
  const event = {
    type: 'quest.completed' as const,
    occurredAt: context.now,
    localDay: today,
    dedupKey: dedupKeyFor('quest.completed', payload) as string,
    payload,
  };
  if (!recurring) {
    return { event, changes: { status: 'done' } };
  }
  const due = dueFromColumns(quest);
  const after = occurrence > today ? occurrence : today;
  const nextDay = nextOccurrence(quest.recurrence_rule as string, occurrence, after);
  const next =
    due.kind === 'appointment'
      ? dueOf(nextDay, timeOf(due.at, due.timeZone), due.timeZone)
      : dueOf(nextDay, null, context.timeZone);
  return { event, changes: dueToColumns(next) };
}

/**
 * Status einer Quest (E17, V2): Backlog ist `open`, Aktiv `active`, Review `review`, Fertig `done`.
 * Archivierte Quests stehen weder in der Liste noch auf dem Board.
 */
export const QUEST_STATUSES = ['open', 'active', 'review', 'done', 'archived'] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number];

/** Spalten des Boards in ihrer Reihenfolge. */
export const BOARD_STATUSES = ['open', 'active', 'review', 'done'] as const;
export type BoardStatus = (typeof BOARD_STATUSES)[number];

export function isBoardStatus(value: string): value is BoardStatus {
  return (BOARD_STATUSES as readonly string[]).includes(value);
}

/** Was die App aus einer Zeile von `quests` zum Verschieben braucht. */
export interface MovableQuest extends CompletableQuest {
  readonly status: string;
}

/** Ergebnis eines Verschiebens: beim Abhaken mit Ereignis, sonst nur der neue Status. */
export type Move = Completion | { readonly event: null; readonly changes: { readonly status: BoardStatus } };

/**
 * Verschiebt eine Quest auf dem Board (ADR 0021). „Fertig“ ist Abhaken, mit demselben Ereignis wie
 * das Häkchen in der Liste. Aus „Fertig“ heraus öffnet die Quest wieder, in der Zielspalte; das
 * Ereignis bleibt, und erneutes Abhaken zählt wegen des fachlichen Schlüssels nicht doppelt.
 * Ohne Änderung oder bei archivierten Quests gibt es nichts zu tun.
 */
export function moveQuest(quest: MovableQuest, target: BoardStatus, context: CompletionContext): Move | null {
  if (quest.status === target || quest.status === 'archived') {
    return null;
  }
  if (target === 'done') {
    return completeQuest(quest, context);
  }
  return { event: null, changes: { status: target } };
}
