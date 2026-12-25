/**
 * Tägliche Herausforderungen in Explore (Roadmap-Schritt 8, Teil 6; ADR 0034): Vorlagen aus eigenen Daten, die
 * Auswahl je Tag und die Leitplanken. Gespeichert werden nur Entscheidungen, als Einträge der Tabelle
 * `adaptations` mit Regeln, die mit `challenge.` beginnen. Rein und ohne React, damit Vitest es prüft.
 */
import { dedupeEvents, localDayOf, type AnyDomainEvent, type StatId } from '@shinka/core';
import { addDays } from '@shinka/lenses';
import { isChallengeRule, type Adaptation } from '../adapt/adapt';
import { dayLabel, type Topic } from './explore';

export const CHALLENGE_RULES = ['challenge.focus', 'challenge.extra_set', 'challenge.listening', 'challenge.insight'] as const;
export type ChallengeRule = (typeof CHALLENGE_RULES)[number];

export { isChallengeRule };

const STAT_OF_RULE: Readonly<Record<ChallengeRule, StatId>> = {
  'challenge.focus': 'DEV',
  'challenge.extra_set': 'FIT',
  'challenge.listening': 'LNG',
  'challenge.insight': 'KNW',
};

export function statOfRule(rule: string): StatId | null {
  return (CHALLENGE_RULES as readonly string[]).includes(rule) ? STAT_OF_RULE[rule as ChallengeRule] : null;
}

/** Bereiche mit Vorlagen; Growth hat keine (ADR 0034, Punkt 2). */
const AREAS: readonly StatId[] = ['DEV', 'FIT', 'LNG', 'KNW'];
export const MAX_CHALLENGES = 3;
/** Pausen nach einer Entscheidung für dieselbe Vorlage und dasselbe Thema (Punkt 5). */
export const ACCEPTED_PAUSE_DAYS = 7;
export const DECLINED_PAUSE_DAYS = 30;
/** So viele Karten braucht eine Sprache für „5 Karten per Hören“, so weit zurück zählt Hören. */
export const LISTENING_CARDS = 5;
export const LISTENING_WINDOW_DAYS = 14;

export interface Challenge {
  readonly rule: ChallengeRule;
  /** Das Thema, eine Quest mit Lens (ADR 0032). */
  readonly target: string;
  readonly stat: StatId;
  readonly title: string;
  readonly reason: string;
}

export interface ChallengeInput {
  readonly today: string;
  readonly timeZone: string;
  /** Themen in der Reihenfolge von Explore, die aktivsten zuerst. */
  readonly topics: readonly Topic[];
  readonly events: readonly AnyDomainEvent[];
  /** Karte → tägliche Quest ihrer Sprache, wie in Explore. */
  readonly questOfCard: ReadonlyMap<string, string>;
  /** Entscheidungen zu Herausforderungen, zusammengefasst wie im Anpassungs-Log. */
  readonly decisions: readonly Adaptation[];
}

interface Facts {
  readonly lastFocus: ReadonlyMap<string, string>;
  readonly lastSet: ReadonlyMap<string, string>;
  readonly lastInsight: ReadonlyMap<string, string>;
  readonly listening: ReadonlySet<string>;
  readonly cards: ReadonlyMap<string, number>;
}

function latest(map: Map<string, string>, key: string, day: string): void {
  const known = map.get(key);
  if (known === undefined || day > known) {
    map.set(key, day);
  }
}

function factsOf(input: ChallengeInput): Facts {
  const lastFocus = new Map<string, string>();
  const lastSet = new Map<string, string>();
  const lastInsight = new Map<string, string>();
  const listening = new Set<string>();
  const from = addDays(input.today, -(LISTENING_WINDOW_DAYS - 1));
  for (const event of dedupeEvents(input.events).kept) {
    if (event.type === 'focus.session_completed' && event.payload.questId !== null) {
      latest(lastFocus, event.payload.questId, event.localDay);
    } else if (event.type === 'fitness.set_logged') {
      latest(lastSet, event.payload.questId, event.localDay);
    } else if (event.type === 'knowledge.insight_captured') {
      latest(lastInsight, event.payload.questId, event.localDay);
    } else if (event.type === 'language.card_reviewed' && event.payload.method === 'listening' && event.localDay >= from && event.localDay <= input.today) {
      const quest = input.questOfCard.get(event.payload.cardId);
      if (quest !== undefined) {
        listening.add(quest);
      }
    }
  }
  const cards = new Map<string, number>();
  for (const quest of input.questOfCard.values()) {
    cards.set(quest, (cards.get(quest) ?? 0) + 1);
  }
  return { lastFocus, lastSet, lastInsight, listening, cards };
}

/** Die Vorlage eines Themas, wenn sie heute passt (ADR 0034, Punkt 2). */
function challengeOf(topic: Topic, facts: Facts, today: string): Challenge | null {
  const base = { target: topic.id, stat: topic.stat };
  switch (topic.stat) {
    case 'DEV': {
      const last = facts.lastFocus.get(topic.id);
      if (last === today) {
        return null;
      }
      return {
        ...base,
        rule: 'challenge.focus',
        title: `25 Minuten Fokus auf „${topic.title}“`,
        reason: last === undefined ? 'Noch keine Fokus-Session für dieses Projekt.' : `Zuletzt ${dayLabel(last, today)} im Fokus.`,
      };
    }
    case 'FIT': {
      const last = facts.lastSet.get(topic.id);
      if (last === today) {
        return null;
      }
      return last === undefined
        ? { ...base, rule: 'challenge.extra_set', title: `Erstes Training: „${topic.title}“`, reason: 'Noch kein Satz eingetragen.' }
        : {
            ...base,
            rule: 'challenge.extra_set',
            title: `Bei „${topic.title}“ einen Satz mehr als beim letzten Mal`,
            reason: `Zuletzt ${dayLabel(last, today)} trainiert.`,
          };
    }
    case 'LNG': {
      if ((facts.cards.get(topic.id) ?? 0) < LISTENING_CARDS || facts.listening.has(topic.id)) {
        return null;
      }
      return {
        ...base,
        rule: 'challenge.listening',
        title: `5 Karten ${topic.title} per Hören üben`,
        reason: 'In den letzten zwei Wochen nichts per Hören geübt.',
      };
    }
    case 'KNW': {
      const last = facts.lastInsight.get(topic.id);
      if (last === today) {
        return null;
      }
      return {
        ...base,
        rule: 'challenge.insight',
        title: `Eine Erkenntnis zu „${topic.title}“ festhalten`,
        reason: last === undefined ? 'Noch keine Erkenntnis festgehalten.' : `Zuletzt ${dayLabel(last, today)} eine Erkenntnis festgehalten.`,
      };
    }
    default:
      return null;
  }
}

/** FNV-1a über einen Text; ergibt für denselben Tag auf jedem Gerät dieselbe Reihenfolge der Bereiche. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** Reihenfolge der Bereiche an einem Tag. */
export function areaOrder(today: string): StatId[] {
  return [...AREAS].sort((a, b) => hashOf(`${today}|${a}`) - hashOf(`${today}|${b}`) || (a < b ? -1 : 1));
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type ChallengeState =
  | { readonly kind: 'open' }
  | { readonly kind: 'accepted'; readonly questId: string | null }
  | { readonly kind: 'declined' };

export interface DailyChallenge extends Challenge {
  readonly state: ChallengeState;
  /** Die Entscheidung von heute, sonst `null`. */
  readonly decision: Adaptation | null;
}

function decidedDay(entry: Adaptation, timeZone: string): string | null {
  return entry.decidedAt === null ? null : localDayOf(entry.decidedAt, timeZone);
}

/** Die Quest, die eine angenommene Herausforderung angelegt hat. */
export function questOfDecision(entry: Pick<Adaptation, 'details'>): string | null {
  return typeof entry.details.quest === 'string' ? entry.details.quest : null;
}

/**
 * Die Herausforderungen von heute (ADR 0034, Punkte 2 und 5): Entscheidungen von heute bleiben stehen, auch wenn
 * ihre Vorlage nicht mehr passt; die übrigen Plätze füllen die Bereiche in der Reihenfolge des Tages, je mit dem
 * aktivsten offenen Thema, das nicht pausiert.
 */
export function dailyChallenges(input: ChallengeInput): DailyChallenge[] {
  const facts = factsOf(input);
  const order = areaOrder(input.today);
  const todays = new Map<StatId, Adaptation>();
  const paused = new Set<string>();
  for (const entry of input.decisions) {
    const stat = statOfRule(entry.rule);
    const day = decidedDay(entry, input.timeZone);
    if (stat === null || day === null || (entry.status !== 'active' && entry.status !== 'declined')) {
      continue;
    }
    if (day === input.today) {
      if (!todays.has(stat)) {
        todays.set(stat, entry);
      }
      continue;
    }
    const pause = entry.status === 'active' ? ACCEPTED_PAUSE_DAYS : DECLINED_PAUSE_DAYS;
    if (daysBetween(day, input.today) < pause) {
      paused.add(`${entry.rule}\u0000${entry.target}`);
    }
  }
  const chosen: DailyChallenge[] = [];
  for (const stat of order) {
    const decided = todays.get(stat);
    if (decided !== undefined) {
      chosen.push({
        rule: decided.rule as ChallengeRule,
        target: decided.target,
        stat,
        title: decided.title,
        reason: decided.reason,
        state: decided.status === 'active' ? { kind: 'accepted', questId: questOfDecision(decided) } : { kind: 'declined' },
        decision: decided,
      });
    }
  }
  for (const stat of order) {
    if (chosen.length >= MAX_CHALLENGES) {
      break;
    }
    if (todays.has(stat)) {
      continue;
    }
    for (const topic of input.topics) {
      if (topic.stat !== stat || topic.done) {
        continue;
      }
      const challenge = challengeOf(topic, facts, input.today);
      if (challenge !== null && !paused.has(`${challenge.rule}\u0000${challenge.target}`)) {
        chosen.push({ ...challenge, state: { kind: 'open' }, decision: null });
        break;
      }
    }
  }
  return chosen.sort((a, b) => order.indexOf(a.stat) - order.indexOf(b.stat));
}
