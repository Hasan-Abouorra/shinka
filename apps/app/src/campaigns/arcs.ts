import { isUuidV7, localDayOf, timestampOfUuidV7, type StatId } from '@shinka/core';
import { addDays, exerciseKey, weekdayOf } from '@shinka/lenses';
import { daysBetween, instantOf } from '../home/episode';
import { isDone, statOf, type CampaignRow, type MissionRow } from './data';
import { goalFits, goalOf, type CampaignGoal } from './goals';

/**
 * Wochen-Arcs (ADR 0039): je Woche eine kleine Aufgabe aus einer Kampagne, nur bei „Voll“. Rein und ohne React;
 * nichts davon wird gespeichert.
 */

/** Tage mit einem Satz der Übung, die ein Fitness-Arc verlangt (Punkt 3). */
export const ARC_TRAINING_DAYS = 2;
/** Abgehakte Quests, die ein Arc ohne messbares Ziel verlangt (Punkt 3). */
export const ARC_QUESTS = 3;
/** Tage mit neuen Karten, aus denen sich die Zahl der Wörter ergibt: neue Karten am Tag × 5 (Punkt 3). */
export const ARC_WORD_DAYS = 5;

/** Der erste Montag der Zählung; die Nummer einer Woche zählt ab ihm. */
const FIRST_MONDAY = '1970-01-05';

export type ArcKind = 'training' | 'words' | 'rhythm' | 'quests';

/** Was die Aufgaben messen, für die Woche des Arcs und davor. */
export interface ArcFacts {
  /** Je Satz die Übung und der lokale Tag seines Ereignisses. */
  readonly setDays: readonly { readonly exercise: string; readonly day: string }[];
  /** Je Sprache die Tage, an denen ihre Einträge zum ersten Mal bewertet wurden, einer je Eintrag. */
  readonly firstReviews: ReadonlyMap<string, readonly string[]>;
  readonly languages: ReadonlyMap<string, { readonly name: string; readonly newCardsPerDay: number }>;
  /** Aktive Tage und Rasttage dieser Woche bis heute und das Wochenziel, wie auf Home. */
  readonly rhythm: { readonly counted: number; readonly target: number };
  /** Abgehakte Quests mit dem lokalen Tag des Ereignisses, wiederkehrende je Termin. */
  readonly completions: readonly { readonly questId: string; readonly day: string }[];
  /** Mission je Quest, nur für Quests mit Mission. */
  readonly missionOfQuest: ReadonlyMap<string, string>;
  readonly missions: readonly MissionRow[];
}

export interface WeeklyArc {
  readonly campaign: CampaignRow;
  readonly stat: StatId | null;
  readonly kind: ArcKind;
  /** Die Aufgabe, etwa „An 2 Tagen Bankdrücken trainieren“. */
  readonly task: string;
  readonly current: number;
  readonly target: number;
  readonly ratio: number;
  readonly achieved: boolean;
  /** Stand, etwa „1 von 2 Tagen“. */
  readonly progressLine: string;
  /** „Geschafft“, „Noch 4 Tage“ oder „Heute ist der letzte Tag“. */
  readonly timeLine: string;
}

/** Warum es keinen Arc gibt: keine Kampagne, nur Kampagnen dieser Woche oder alle abgeschlossen (Punkt 4). */
export type NoArc = 'no-campaign' | 'only-new' | 'all-done';

export type ArcResult = { readonly arc: WeeklyArc } | { readonly arc: null; readonly reason: NoArc };

/** Montag der Woche eines lokalen Tages; die Woche ist die des Wochenrhythmus, Montag bis Sonntag (Punkt 1). */
export function mondayOf(day: string): string {
  return addDays(day, -weekdayOf(day));
}

/** Nummer der Woche ab dem 5. Januar 1970; auf allen Geräten gleich, ohne Wechsel zum Jahreswechsel. */
export function weekNumber(monday: string): number {
  return Math.floor(daysBetween(FIRST_MONDAY, monday) / 7);
}

/**
 * Zeitpunkt des Anlegens in Millisekunden. Er steckt in der UUIDv7 der Kampagne, die auf dem Gerät entsteht (ADR 0005);
 * `created_at` setzt dagegen der Server beim Hochladen, für eine ohne Netz angelegte Kampagne also später. Nur ohne
 * UUIDv7 gilt `created_at`; `null` ohne beides.
 */
function createdMs(campaign: Pick<CampaignRow, 'id' | 'created_at'>): number | null {
  if (isUuidV7(campaign.id)) {
    return timestampOfUuidV7(campaign.id);
  }
  const instant = campaign.created_at === null ? null : instantOf(campaign.created_at);
  return instant === null ? null : Date.parse(instant);
}

/** Lokaler Tag des Anlegens; ohne Zeitpunkt `null`, also noch nicht an der Reihe. */
export function createdDayOf(campaign: Pick<CampaignRow, 'id' | 'created_at'>, timeZone: string): string | null {
  const ms = createdMs(campaign);
  return ms === null ? null : localDayOf(new Date(ms).toISOString(), timeZone);
}

/** Reihenfolge des Anlegens nach dem Zeitpunkt, nicht nach dem Text von `created_at`: Gerät und Server schreiben ihn verschieden. */
export function byCreatedTime(left: CampaignRow, right: CampaignRow): number {
  const a = createdMs(left) ?? 0;
  const b = createdMs(right) ?? 0;
  return a === b ? left.id.localeCompare(right.id) : a - b;
}

/**
 * Die Kampagne des Arcs dieser Woche (Punkt 2): reihum unter den Kampagnen, die vor dem Montag angelegt wurden, in der
 * Reihenfolge des Anlegens; ist die an der Reihe abgeschlossen, die nächste aktive.
 */
export function arcCampaign(
  campaigns: readonly CampaignRow[],
  monday: string,
  timeZone: string,
): { readonly campaign: CampaignRow } | { readonly campaign: null; readonly reason: NoArc } {
  if (campaigns.length === 0) {
    return { campaign: null, reason: 'no-campaign' };
  }
  const eligible = campaigns
    .filter((campaign) => {
      const day = createdDayOf(campaign, timeZone);
      return day !== null && day < monday;
    })
    .sort(byCreatedTime);
  if (eligible.length === 0) {
    return { campaign: null, reason: 'only-new' };
  }
  const start = weekNumber(monday) % eligible.length;
  for (let offset = 0; offset < eligible.length; offset += 1) {
    const campaign = eligible[(start + offset) % eligible.length]!;
    if (!isDone(campaign)) {
      return { campaign };
    }
  }
  return { campaign: null, reason: 'all-done' };
}

function count(value: number, one: string, many: string): string {
  return `${value.toLocaleString('de-DE')} ${value === 1 ? one : many}`;
}

function inWeek(day: string, monday: string): boolean {
  return day >= monday && day <= addDays(monday, 6);
}

interface Task {
  readonly kind: ArcKind;
  readonly task: string;
  readonly current: number;
  readonly target: number;
  readonly unit: readonly [one: string, many: string];
}

function fittingGoal(campaign: CampaignRow, stat: StatId | null): CampaignGoal | null {
  const goal = goalOf(campaign.goal);
  return goal !== null && stat !== null && goalFits(goal, stat) ? goal : null;
}

/** Die Aufgabe nach dem Ziel der Kampagne (Punkt 3). */
function taskOf(campaign: CampaignRow, stat: StatId | null, facts: ArcFacts, monday: string): Task {
  const goal = fittingGoal(campaign, stat);
  if (goal !== null && (goal.kind === 'weight' || goal.kind === 'reps')) {
    const key = exerciseKey(goal.exercise);
    const days = new Set(facts.setDays.filter((set) => exerciseKey(set.exercise) === key && inWeek(set.day, monday)).map((set) => set.day));
    return {
      kind: 'training',
      task: `An ${ARC_TRAINING_DAYS} Tagen ${goal.exercise} trainieren`,
      current: days.size,
      target: ARC_TRAINING_DAYS,
      unit: ['Tag', 'Tagen'],
    };
  }
  const language = goal?.kind === 'words' ? facts.languages.get(goal.languageId) : undefined;
  if (goal?.kind === 'words' && language !== undefined) {
    const target = Math.max(1, language.newCardsPerDay * ARC_WORD_DAYS);
    const learned = (facts.firstReviews.get(goal.languageId) ?? []).filter((day) => inWeek(day, monday)).length;
    return {
      kind: 'words',
      task: `${target === 1 ? '1 neues Wort' : `${target.toLocaleString('de-DE')} neue Wörter`} in ${language.name} lernen`,
      current: learned,
      target,
      unit: ['Wort', 'Wörtern'],
    };
  }
  if (goal?.kind === 'streak') {
    const target = facts.rhythm.target;
    return {
      kind: 'rhythm',
      task: `Das Wochenziel von ${count(target, 'Tag', 'Tagen')} erreichen`,
      current: facts.rhythm.counted,
      target,
      unit: ['Tag', 'Tagen'],
    };
  }
  const missions = new Set(facts.missions.filter((mission) => mission.campaign_id === campaign.id).map((mission) => mission.id));
  const done = facts.completions.filter((completion) => {
    const mission = facts.missionOfQuest.get(completion.questId);
    return mission !== undefined && missions.has(mission) && inWeek(completion.day, monday);
  }).length;
  return {
    kind: 'quests',
    task: `${ARC_QUESTS} Quests aus „${campaign.title}“ erledigen`,
    current: done,
    target: ARC_QUESTS,
    unit: ['Quest', 'Quests'],
  };
}

/** Der Arc einer Kampagne für die Woche von `today`, mit Stand und verbleibenden Tagen (Punkte 3 und 4). */
export function arcOf(campaign: CampaignRow, facts: ArcFacts, today: string): WeeklyArc {
  const monday = mondayOf(today);
  const stat = statOf(campaign.stat);
  const task = taskOf(campaign, stat, facts, monday);
  const achieved = task.current >= task.target;
  const left = daysBetween(today, addDays(monday, 6)) + 1;
  return {
    campaign,
    stat,
    kind: task.kind,
    task: task.task,
    current: task.current,
    target: task.target,
    ratio: Math.min(1, task.current / task.target),
    achieved,
    progressLine: `${task.current.toLocaleString('de-DE')} von ${count(task.target, task.unit[0], task.unit[1])}`,
    timeLine: achieved ? 'Geschafft' : left <= 1 ? 'Heute ist der letzte Tag' : `Noch ${left} Tage`,
  };
}

/** Der Arc dieser Woche oder warum es keinen gibt. */
export function weeklyArc(campaigns: readonly CampaignRow[], facts: ArcFacts, today: string, timeZone: string): ArcResult {
  const chosen = arcCampaign(campaigns, mondayOf(today), timeZone);
  return chosen.campaign === null ? { arc: null, reason: chosen.reason } : { arc: arcOf(chosen.campaign, facts, today) };
}

/** Text ohne Arc (Punkt 4). */
export function noArcLine(reason: NoArc): string {
  switch (reason) {
    case 'no-campaign':
      return 'Noch keine Kampagne. Leg in Quests eine an; ab dem Montag darauf kommt jede Woche ein Arc aus ihr.';
    case 'only-new':
      return 'Dein erster Arc kommt am Montag, aus den Kampagnen, die du bis dahin angelegt hast.';
    case 'all-done':
      return 'Alle Kampagnen sind abgeschlossen. Der nächste Arc kommt aus einer aktiven Kampagne.';
  }
}

/** Tag der ersten Bewertung je Eintrag, wie {@link FIRST_REVIEWS} sie liefert, gruppiert nach Sprache. */
export function firstReviewsByLanguage(rows: readonly { readonly language_id: string; readonly first_day: string | null }[]): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const row of rows) {
    if (row.first_day !== null) {
      result.set(row.language_id, [...(result.get(row.language_id) ?? []), row.first_day]);
    }
  }
  return result;
}

/** Je Eintrag mit Bewertung der Tag seiner ersten Bewertung (Punkt 3, Sprach-Ziel). */
export const FIRST_REVIEWS = `SELECT e.language_id AS language_id, MIN(r.local_day) AS first_day
FROM vocab_entries e JOIN cards c ON c.entry_id = e.id JOIN review_logs r ON r.card_id = c.id
GROUP BY e.id, e.language_id`;
/** Mission je Quest; Quests ohne Mission zählen für keinen Arc. */
export const QUEST_MISSIONS = 'SELECT id, mission_id FROM quests WHERE mission_id IS NOT NULL';
