/**
 * Explore (Roadmap-Schritt 8, Teil 4; ADR 0032): Wissenskarte, Lernpfade, Leseliste und Sammlungen, alles aus
 * vorhandenen Daten. Rein und ohne React, damit Vitest es prüft; nichts davon wird gespeichert.
 */
import { STATS, dedupeEvents, type AnyDomainEvent, type StatId } from '@shinka/core';
import { LENSES, sourcePercent, type LensId } from '@shinka/lenses';
import { readingNowOf, sourcesOf, subquestionsOf, type KnowledgeItemRow } from '../lenses/knowledge/data';
import { stepsOf } from '../lenses/dev/data';

export interface ExploreQuest {
  readonly id: string;
  readonly title: string;
  readonly lens: string;
  readonly status: string;
  /** Tags der Quest als JSON-Text, wie die Datenbank sie liefert. */
  readonly tags?: string | null;
}

export type ExploreItem = KnowledgeItemRow & { readonly quest_id: string };

export interface ExploreNote {
  readonly id: string;
  readonly quest_id: string | null;
  readonly body: string;
  readonly tags: string | null;
}

export interface ExploreEntry {
  readonly id: string;
  readonly language_id: string;
  readonly language_name: string;
  readonly daily_quest_id: string | null;
  readonly payload: string | null;
  readonly tags: string | null;
}

function json(raw: string | null | undefined): unknown {
  try {
    return JSON.parse(raw ?? 'null') as unknown;
  } catch {
    return null;
  }
}

/** Tags aus einer JSON-Liste; anderes zählt nicht. */
export function tagsOf(raw: string | null | undefined): string[] {
  const value = json(raw);
  return Array.isArray(value)
    ? value.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter((tag) => tag !== '')
    : [];
}

/** Tags sind gleich, gleich in welcher Schreibweise (ADR 0032, Punkt 7). */
export function tagKey(tag: string): string {
  return tag.trim().toLocaleLowerCase('de-DE');
}

/** Bereich einer Lens; allgemeine Quests und unbekannte Lenses zahlen auf keinen ein. */
export function statOfLens(lens: string): StatId | null {
  return Object.hasOwn(LENSES, lens) ? LENSES[lens as LensId].stat : null;
}

/** Zu welcher Quest ein Ereignis gehört; Karten über Eintrag und Sprache zu deren täglicher Quest. */
export function questOfEvent(event: AnyDomainEvent, questOfCard: ReadonlyMap<string, string>): string | null {
  switch (event.type) {
    case 'quest.completed':
    case 'dev.step_completed':
    case 'fitness.set_logged':
    case 'knowledge.insight_captured':
      return event.payload.questId;
    case 'focus.session_completed':
      return event.payload.questId;
    case 'language.card_reviewed':
    case 'language.card_recognized':
      return questOfCard.get(event.payload.cardId) ?? null;
    default:
      return null;
  }
}

export interface Steps {
  readonly done: number;
  readonly total: number;
  readonly next: string | null;
}

/** Teilfragen einer Wissens-Quest und Schritte einer Dev-Quest, je Quest; die erste offene ist „Als Nächstes“. */
export function stepsByQuest(quests: readonly ExploreQuest[], items: readonly ExploreItem[]): Map<string, Steps> {
  const rows = new Map<string, ExploreItem[]>();
  for (const item of items) {
    const list = rows.get(item.quest_id);
    if (list === undefined) {
      rows.set(item.quest_id, [item]);
    } else {
      list.push(item);
    }
  }
  const result = new Map<string, Steps>();
  for (const quest of quests) {
    const own = rows.get(quest.id) ?? [];
    const steps =
      quest.lens === 'knowledge'
        ? subquestionsOf(own).map((step) => ({ text: step.text, done: step.answered, position: step.position, id: step.id }))
        : quest.lens === 'dev'
          ? stepsOf(own.map((row) => ({ ...row, done: Boolean(row.done) }))).map((step) => ({
              text: step.title,
              done: step.done,
              position: step.position,
              id: step.id,
            }))
          : [];
    if (steps.length === 0) {
      continue;
    }
    const ordered = [...steps].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    result.set(quest.id, {
      done: ordered.filter((step) => step.done).length,
      total: ordered.length,
      next: ordered.find((step) => !step.done)?.text ?? null,
    });
  }
  return result;
}

export interface TopicInput {
  readonly quests: readonly ExploreQuest[];
  readonly events: readonly AnyDomainEvent[];
  /** Karte → tägliche Quest ihrer Sprache. */
  readonly questOfCard: ReadonlyMap<string, string>;
  /** Tags je Quest außer den eigenen: Erkenntnisse einer Wissens-Quest, Einträge einer Sprache. */
  readonly tagsOfQuest: ReadonlyMap<string, readonly string[]>;
  readonly steps: ReadonlyMap<string, Steps>;
}

export interface Topic {
  readonly id: string;
  readonly title: string;
  readonly stat: StatId;
  readonly done: boolean;
  /** Verschiedene Tage mit einem Ereignis des Themas (ADR 0032, Punkt 5). */
  readonly activeDays: number;
  readonly lastDay: string | null;
  readonly focusMinutes: number;
  /** Tags in der ersten Schreibweise, je Schreibweise einmal, alphabetisch. */
  readonly tags: readonly string[];
  readonly next: string | null;
}

function uniqueTags(tags: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const tag of tags) {
    const key = tagKey(tag);
    if (key !== '' && !seen.has(key)) {
      seen.set(key, tag.trim());
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'de'));
}

function compareTopics(a: Topic, b: Topic): number {
  if (a.activeDays !== b.activeDays) {
    return b.activeDays - a.activeDays;
  }
  if (a.lastDay !== b.lastDay) {
    return a.lastDay === null ? 1 : b.lastDay === null ? -1 : a.lastDay < b.lastDay ? 1 : -1;
  }
  return a.title.localeCompare(b.title, 'de') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Themen der Wissenskarte (ADR 0032, Punkt 4), die aktivsten zuerst. */
export function topicsOf(input: TopicInput): Topic[] {
  const days = new Map<string, Set<string>>();
  const focus = new Map<string, number>();
  for (const event of dedupeEvents(input.events).kept) {
    const questId = questOfEvent(event, input.questOfCard);
    if (questId === null) {
      continue;
    }
    const set = days.get(questId);
    if (set === undefined) {
      days.set(questId, new Set([event.localDay]));
    } else {
      set.add(event.localDay);
    }
    if (event.type === 'focus.session_completed') {
      focus.set(questId, (focus.get(questId) ?? 0) + event.payload.minutes);
    }
  }
  const topics: Topic[] = [];
  for (const quest of input.quests) {
    const stat = statOfLens(quest.lens);
    if (stat === null) {
      continue;
    }
    const own = days.get(quest.id) ?? new Set<string>();
    const sorted = [...own].sort();
    topics.push({
      id: quest.id,
      title: quest.title,
      stat,
      done: quest.status === 'done',
      activeDays: own.size,
      lastDay: sorted.at(-1) ?? null,
      focusMinutes: focus.get(quest.id) ?? 0,
      tags: uniqueTags([...tagsOf(quest.tags), ...(input.tagsOfQuest.get(quest.id) ?? [])]),
      next: input.steps.get(quest.id)?.next ?? null,
    });
  }
  return topics.sort(compareTopics);
}

/** Maße der Karte in Punkten; die Ansicht skaliert sie auf ihre Breite. */
export const MAP = { width: 360, height: 300, cx: 180, cy: 150, radius: 118 } as const;
export const MAX_STARS = 24;
/** Sechs Abstände von der Mitte und vier Winkel im Sektor ergeben 24 verschiedene Plätze je Sektor. */
const RINGS = [0.62, 0.86, 0.4, 0.96, 0.52, 0.76] as const;
const OFFSETS = [0, -18, 18, -27] as const;

export interface Star {
  readonly topic: Topic;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /** 0 bis 1: je mehr aktive Tage, desto heller. */
  readonly brightness: number;
}

export interface Link {
  readonly a: string;
  readonly b: string;
  /** Gemeinsame Tags in der Schreibweise des ersten Themas. */
  readonly tags: readonly string[];
}

export interface StarMap {
  readonly stars: readonly Star[];
  readonly links: readonly Link[];
  /** Themen, die nicht mehr auf die Karte passen. */
  readonly hidden: number;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Feste Anordnung (ADR 0032, Punkt 6): fünf Sektoren in der Reihenfolge der Stats, im Sektor die aktivsten
 * Themen zuerst auf festen Plätzen. Gleiche Daten ergeben auf jedem Gerät dieselbe Karte.
 */
export function starMapOf(topics: readonly Topic[]): StarMap {
  const shown = topics.slice(0, MAX_STARS);
  const maxDays = Math.max(1, ...shown.map((topic) => topic.activeDays));
  const stars: Star[] = [];
  STATS.forEach((stat, sector) => {
    const own = shown.filter((topic) => topic.stat === stat);
    const center = -90 + sector * (360 / STATS.length);
    own.forEach((topic, index) => {
      const ring = RINGS[index % RINGS.length]!;
      const offset = OFFSETS[((index % RINGS.length) + Math.floor(index / RINGS.length)) % OFFSETS.length]!;
      const angle = ((center + offset) * Math.PI) / 180;
      const share = Math.sqrt(topic.activeDays / maxDays);
      stars.push({
        topic,
        x: round(MAP.cx + MAP.radius * ring * Math.cos(angle)),
        y: round(MAP.cy + MAP.radius * ring * Math.sin(angle)),
        r: topic.activeDays === 0 ? 4 : round(5 + 9 * share),
        brightness: topic.activeDays === 0 ? 0.35 : round(0.4 + 0.6 * share),
      });
    });
  });
  const links: Link[] = [];
  for (let i = 0; i < shown.length; i += 1) {
    for (let j = i + 1; j < shown.length; j += 1) {
      const a = shown[i]!;
      const b = shown[j]!;
      const other = new Set(b.tags.map(tagKey));
      const shared = a.tags.filter((tag) => other.has(tagKey(tag)));
      if (shared.length > 0) {
        links.push({ a: a.id, b: b.id, tags: shared });
      }
    }
  }
  return { stars, links, hidden: topics.length - shown.length };
}

/**
 * Seitenlänge der tippbaren Fläche je Stern in Pixeln (ADR 0042): höchstens `max`, aber so klein, dass sich keine
 * zwei Flächen überlappen. Quadrate mit dem Abstand zum nächsten Stern geteilt durch √2 berühren sich höchstens,
 * auch schräg. Sonst nähme ein Stern dem anderen die Mitte weg, und WCAG 2.5.8 verlangt freie Flächen.
 */
export function starHitSizes(stars: readonly Pick<Star, 'x' | 'y'>[], factor: number, max: number): number[] {
  return stars.map((star, index) => {
    let nearest = Number.POSITIVE_INFINITY;
    stars.forEach((other, otherIndex) => {
      if (otherIndex !== index) {
        nearest = Math.min(nearest, Math.hypot(star.x - other.x, star.y - other.y));
      }
    });
    return Math.min(max, (nearest * factor) / Math.SQRT2);
  });
}

export interface PathView {
  readonly questId: string;
  readonly title: string;
  readonly stat: StatId;
  readonly done: number;
  readonly total: number;
  readonly next: string | null;
}

export const MAX_PATHS = 6;

/** Lernpfade (ADR 0032, Punkt 9): offene Wissens- und Dev-Quests mit Schritten, die zuletzt aktiven zuerst. */
export function pathsOf(quests: readonly ExploreQuest[], steps: ReadonlyMap<string, Steps>, topics: readonly Topic[]): PathView[] {
  const order = new Map(topics.map((topic, index) => [topic.id, index]));
  const lastDay = new Map(topics.map((topic) => [topic.id, topic.lastDay]));
  return quests
    .filter((quest) => quest.status !== 'done' && (quest.lens === 'knowledge' || quest.lens === 'dev') && steps.has(quest.id))
    .map((quest) => {
      const own = steps.get(quest.id)!;
      return { questId: quest.id, title: quest.title, stat: statOfLens(quest.lens)!, done: own.done, total: own.total, next: own.next };
    })
    .sort((a, b) => {
      const dayA = lastDay.get(a.questId) ?? null;
      const dayB = lastDay.get(b.questId) ?? null;
      if (dayA !== dayB) {
        return dayA === null ? 1 : dayB === null ? -1 : dayA < dayB ? 1 : -1;
      }
      return (order.get(a.questId) ?? 0) - (order.get(b.questId) ?? 0);
    })
    .slice(0, MAX_PATHS);
}

export type ReadingState = 'reading' | 'started' | 'unread' | 'finished';

export interface ReadingItem {
  readonly id: string;
  readonly questId: string;
  readonly title: string;
  readonly author: string | null;
  readonly state: ReadingState;
  readonly percent: number;
}

const READING_ORDER: Readonly<Record<ReadingState, number>> = { reading: 0, started: 1, unread: 2, finished: 3 };

/** Leseliste (ADR 0032, Punkt 10): alle Quellen aller Wissens-Quests, gelesene am Ende. */
export function readingListOf(items: readonly ExploreItem[]): ReadingItem[] {
  const questOf = new Map(items.map((item) => [item.id, item.quest_id]));
  const sources = sourcesOf(items);
  const now = readingNowOf(sources);
  return sources
    .map((source) => {
      const percent = sourcePercent(source.payload);
      const state: ReadingState =
        source.id === now ? 'reading' : percent >= 100 ? 'finished' : percent > 0 ? 'started' : 'unread';
      return { source, item: { id: source.id, questId: questOf.get(source.id)!, title: source.payload.title, author: source.payload.author ?? null, state, percent } };
    })
    .sort(
      (a, b) =>
        READING_ORDER[a.item.state] - READING_ORDER[b.item.state] ||
        b.source.changedAt - a.source.changedAt ||
        (a.source.id < b.source.id ? -1 : a.source.id > b.source.id ? 1 : 0),
    )
    .map(({ item }) => item);
}

/** „liest du, 40 %“, „angefangen, 12 %“, „noch nicht begonnen“, „gelesen“. */
export function readingLabel(item: Pick<ReadingItem, 'state' | 'percent'>): string {
  switch (item.state) {
    case 'reading':
      return `liest du, ${item.percent} %`;
    case 'started':
      return `angefangen, ${item.percent} %`;
    case 'unread':
      return 'noch nicht begonnen';
    case 'finished':
      return 'gelesen';
  }
}

export interface CollectionItem {
  readonly kind: 'note' | 'entry';
  readonly id: string;
  readonly text: string;
  /** Erkenntnisse öffnen ihre Quest, Wörter ihre Sprache. */
  readonly questId: string | null;
  readonly languageId: string | null;
  /** Titel der Quest oder Name der Sprache. */
  readonly context: string;
}

export interface Collection {
  readonly key: string;
  readonly tag: string;
  readonly notes: number;
  readonly entries: number;
  readonly items: readonly CollectionItem[];
}

const EXCERPT = 120;

function excerpt(text: string): string {
  const line = text.split('\n').find((part) => part.trim() !== '')?.trim() ?? '';
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT - 1).trimEnd()}…` : line;
}

/** Wort und Bedeutung eines Eintrags: die ersten beiden Felder, wie in der Liste der Sprach-Lens. */
function entryText(raw: string | null): string {
  const payload = json(raw) as { fields?: unknown } | null;
  const fields = Array.isArray(payload?.fields) ? (payload.fields as unknown[]) : [];
  const values = fields
    .map((field) => (field !== null && typeof field === 'object' ? (field as { value?: unknown }).value : undefined))
    .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
    .slice(0, 2);
  return values.join(' – ');
}

/** Sammlungen (ADR 0032, Punkt 11): Tags mit mindestens zwei Erkenntnissen oder Einträgen, nach Anzahl. */
export function collectionsOf(
  notes: readonly ExploreNote[],
  entries: readonly ExploreEntry[],
  questTitles: ReadonlyMap<string, string>,
): Collection[] {
  const groups = new Map<string, { tag: string; items: CollectionItem[] }>();
  const add = (tag: string, item: CollectionItem) => {
    const key = tagKey(tag);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { tag: tag.trim(), items: [item] });
    } else if (!group.items.some((known) => known.kind === item.kind && known.id === item.id)) {
      group.items.push(item);
    }
  };
  for (const note of notes) {
    const item: CollectionItem = {
      kind: 'note',
      id: note.id,
      text: excerpt(note.body),
      questId: note.quest_id,
      languageId: null,
      context: (note.quest_id === null ? undefined : questTitles.get(note.quest_id)) ?? 'Erkenntnis',
    };
    for (const tag of tagsOf(note.tags)) {
      add(tag, item);
    }
  }
  for (const entry of entries) {
    const item: CollectionItem = {
      kind: 'entry',
      id: entry.id,
      text: entryText(entry.payload),
      questId: null,
      languageId: entry.language_id,
      context: entry.language_name,
    };
    for (const tag of tagsOf(entry.tags)) {
      add(tag, item);
    }
  }
  return [...groups.entries()]
    .filter(([, group]) => group.items.length >= 2)
    .map(([key, group]) => ({
      key,
      tag: group.tag,
      notes: group.items.filter((item) => item.kind === 'note').length,
      entries: group.items.filter((item) => item.kind === 'entry').length,
      items: group.items,
    }))
    .sort((a, b) => b.items.length - a.items.length || a.tag.localeCompare(b.tag, 'de'));
}

function countOf(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/** „3 Erkenntnisse zu „Verfassung““, „2 Einträge zu …“ oder beides. */
export function collectionLabel(collection: Pick<Collection, 'tag' | 'notes' | 'entries'>): string {
  const parts = [
    collection.notes > 0 ? countOf(collection.notes, 'Erkenntnis', 'Erkenntnisse') : null,
    collection.entries > 0 ? countOf(collection.entries, 'Eintrag', 'Einträge') : null,
  ].filter((part): part is string => part !== null);
  return `${parts.join(' und ')} zu „${collection.tag}“`;
}

/** Tag JJJJ-MM-TT als „heute“, „gestern“ oder „am 24.12.“. */
export function dayLabel(day: string, today: string): string {
  if (day === today) {
    return 'heute';
  }
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  const difference = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(year, month - 1, date)) / 86_400_000);
  if (difference === 1) {
    return 'gestern';
  }
  return `am ${String(date).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year === ty ? '' : String(year)}`;
}

/** „An 12 Tagen dran, zuletzt heute.“ oder „Noch nichts eingetragen.“ */
export function daysLine(topic: Pick<Topic, 'activeDays' | 'lastDay'>, today: string): string {
  if (topic.activeDays === 0 || topic.lastDay === null) {
    return 'Noch nichts eingetragen.';
  }
  const days = topic.activeDays === 1 ? 'An einem Tag dran' : `An ${topic.activeDays} Tagen dran`;
  // Der Punkt nach „am 24.12.“ schließt zugleich den Satz.
  const last = dayLabel(topic.lastDay, today);
  return `${days}, zuletzt ${last}${last.endsWith('.') ? '' : '.'}`;
}

/** „45 Min. Fokus“, „3 Std. 20 Min. Fokus“; ohne Fokus nichts. */
export function focusLine(minutes: number): string | null {
  if (minutes <= 0) {
    return null;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} Min. Fokus`;
  }
  return rest === 0 ? `${hours} Std. Fokus` : `${hours} Std. ${rest} Min. Fokus`;
}
