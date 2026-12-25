import { STATS, type StatId } from '@shinka/core';
import type { LensId } from '@shinka/lenses';
import { dayLabel } from '../quests/labels';
import { QUEST_COLUMNS } from '../quests/rows';

/** Eine Kampagne, wie die Screens sie lesen (ADR 0037); Ziel und Status seit V9 (ADR 0038). */
export interface CampaignRow {
  readonly id: string;
  readonly title: string;
  readonly stat: string | null;
  /** JSON-Text des Ziels oder `null`; `goalOf` liest es. */
  readonly goal?: string | null;
  /** `active` oder `done`; fehlt bei Zeilen von vor V9 und heißt dann aktiv. */
  readonly status?: string | null;
  readonly created_at: string | null;
}

/** Eine Mission; `campaign_id` kann ins Leere zeigen, bis der Sync die Löschung bringt. */
export interface MissionRow {
  readonly id: string;
  readonly campaign_id: string | null;
  readonly title: string;
  readonly status: string;
  readonly due_on: string | null;
  readonly created_at: string | null;
}

/** Quests je Mission: alle sichtbaren, die einmaligen und davon die erledigten. */
export interface MissionCount {
  readonly mission_id: string;
  readonly quests: number;
  readonly countable: number;
  readonly done: number;
}

export const CAMPAIGNS = 'SELECT id, title, stat, goal, status, created_at FROM campaigns';

/** Ob eine Kampagne abgeschlossen ist (ADR 0038, Punkt 5). */
export function isDone(campaign: Pick<CampaignRow, 'status'>): boolean {
  return campaign.status === 'done';
}

/** Einträge je Sprache mit einer Karte, die nicht mehr neu ist, also mindestens einmal bewertet (ADR 0038, Punkt 1). */
export const LEARNED_WORDS = `SELECT e.language_id AS language_id, COUNT(DISTINCT e.id) AS learned
FROM vocab_entries e JOIN cards c ON c.entry_id = e.id
WHERE EXISTS (SELECT 1 FROM review_logs r WHERE r.card_id = c.id)
GROUP BY e.language_id`;
export const MISSIONS = 'SELECT id, campaign_id, title, status, due_on, created_at FROM missions';

/**
 * Archivierte Quests zählen nicht; wiederkehrende zählen zu den Quests, aber nicht zum Fortschritt,
 * denn sie sind nie erledigt (ADR 0037, Punkt 3).
 */
export const MISSION_COUNTS = `SELECT mission_id,
  COUNT(*) AS quests,
  SUM(CASE WHEN recurrence_rule IS NULL THEN 1 ELSE 0 END) AS countable,
  SUM(CASE WHEN recurrence_rule IS NULL AND status = 'done' THEN 1 ELSE 0 END) AS done
FROM quests WHERE mission_id IS NOT NULL AND status <> 'archived' GROUP BY mission_id`;

/** Quests einer Mission: offene zuerst nach Termin, erledigte am Ende; archivierte nicht. */
export const QUESTS_OF_MISSION = `SELECT ${QUEST_COLUMNS} FROM quests WHERE mission_id = ? AND status <> 'archived'
ORDER BY CASE WHEN status = 'done' THEN 1 ELSE 0 END, COALESCE(due_on, substr(due_at, 1, 10), '9999-12-31'), created_at, id`;

/** Die Lens, deren Siegel und Farbe ein Bereich trägt; Growth ist die Stat der Rituale. */
export const STAT_LENS: Readonly<Record<StatId, LensId>> = {
  DEV: 'dev',
  FIT: 'fitness',
  LNG: 'language',
  KNW: 'knowledge',
  GRW: 'ritual',
};

export function statOf(raw: string | null): StatId | null {
  return raw !== null && (STATS as readonly string[]).includes(raw) ? (raw as StatId) : null;
}

/** Lens für Siegel und Farbe; ohne bekannten Bereich „Allgemein“. */
export function lensOfCampaign(campaign: Pick<CampaignRow, 'stat'>): LensId {
  const stat = statOf(campaign.stat);
  return stat === null ? 'general' : STAT_LENS[stat];
}

export const TITLE_MAX = 200;

/** Titel ohne Ränder; `null`, wenn er leer oder länger als 200 Zeichen ist (wie die Prüfung in V1). */
export function titleOf(input: string): string | null {
  const title = input.trim();
  return title.length === 0 || [...title].length > TITLE_MAX ? null : title;
}

function byCreation<T extends { readonly id: string; readonly created_at: string | null }>(left: T, right: T): number {
  const a = left.created_at ?? '';
  const b = right.created_at ?? '';
  return a === b ? left.id.localeCompare(right.id) : a.localeCompare(b);
}

/**
 * Kampagnen in der Reihenfolge des Anlegens, auf allen Geräten gleich (Punkt 2); abgeschlossene stehen hinter den
 * aktiven (ADR 0038, Punkt 5).
 */
export function orderCampaigns(campaigns: readonly CampaignRow[]): CampaignRow[] {
  return [...campaigns].sort((left, right) => Number(isDone(left)) - Number(isDone(right)) || byCreation(left, right));
}

/**
 * Aktive Missionen zuerst, nach ihrem Ende und ohne Ende in der Reihenfolge des Anlegens, darunter
 * die abgeschlossenen (Punkt 5).
 */
export function orderMissions(missions: readonly MissionRow[]): MissionRow[] {
  const rank = (mission: MissionRow): number => (mission.status !== 'done' ? (mission.due_on !== null ? 0 : 1) : 2);
  return [...missions].sort((left, right) => {
    const byRank = rank(left) - rank(right);
    if (byRank !== 0) {
      return byRank;
    }
    if (rank(left) === 0 && left.due_on !== right.due_on) {
      return left.due_on! < right.due_on! ? -1 : 1;
    }
    return byCreation(left, right);
  });
}

/** Missionen einer Kampagne, ohne archivierte. */
export function missionsOf(campaignId: string, missions: readonly MissionRow[]): MissionRow[] {
  return orderMissions(missions.filter((mission) => mission.campaign_id === campaignId && mission.status !== 'archived'));
}

/** Missionen ohne Kampagne oder mit einer, die es auf dem Gerät nicht mehr gibt (Punkt 12). */
export function orphanMissions(missions: readonly MissionRow[], campaigns: readonly CampaignRow[]): MissionRow[] {
  const known = new Set(campaigns.map((campaign) => campaign.id));
  return orderMissions(
    missions.filter((mission) => mission.status !== 'archived' && (mission.campaign_id === null || !known.has(mission.campaign_id))),
  );
}

export interface Progress {
  readonly missions: number;
  readonly quests: number;
  readonly countable: number;
  readonly done: number;
}

/** Stand einer Mission: Ist sie abgeschlossen, zählen alle ihre einmaligen Quests als erledigt (Punkt 3). */
export function missionProgress(mission: MissionRow, counts: ReadonlyMap<string, MissionCount>): Progress {
  const count = counts.get(mission.id);
  const quests = Number(count?.quests ?? 0);
  const countable = Number(count?.countable ?? 0);
  const done = mission.status === 'done' ? countable : Math.min(countable, Number(count?.done ?? 0));
  return { missions: 1, quests, countable, done };
}

/** Stand einer Kampagne über ihre Missionen. */
export function campaignProgress(missions: readonly MissionRow[], counts: ReadonlyMap<string, MissionCount>): Progress {
  return missions.reduce<Progress>(
    (sum, mission) => {
      const part = missionProgress(mission, counts);
      return {
        missions: sum.missions + 1,
        quests: sum.quests + part.quests,
        countable: sum.countable + part.countable,
        done: sum.done + part.done,
      };
    },
    { missions: 0, quests: 0, countable: 0, done: 0 },
  );
}

/** Anteil von 0 bis 1 für den Balken; ohne zählende Quests 0. */
export function ratioOf(progress: Progress): number {
  return progress.countable === 0 ? 0 : progress.done / progress.countable;
}

function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}

/** Zeile unter dem Balken einer Karte, etwa „2 Missionen, 11 Quests“ (Punkt 2). */
export function cardLine(progress: Progress): string {
  return progress.missions === 0
    ? 'Noch keine Mission'
    : `${count(progress.missions, 'Mission', 'Missionen')}, ${count(progress.quests, 'Quest', 'Quests')}`;
}

/** Fortschritt in Worten, etwa „3 von 11 Quests erledigt“. */
export function progressLine(progress: Progress): string {
  if (progress.quests === 0) {
    return 'Noch keine Quests';
  }
  if (progress.countable === 0) {
    return 'Nur wiederkehrende Quests; sie zählen nicht zum Fortschritt';
  }
  return `${progress.done} von ${count(progress.countable, 'Quest', 'Quests')} erledigt`;
}

/** Zeile einer Mission in ihrer Kampagne, etwa „bis 31.1. · 3 von 5 Quests erledigt“. */
export function missionLine(mission: MissionRow, progress: Progress, today: string): string {
  if (mission.status === 'done') {
    return progress.quests === 0 ? 'Abgeschlossen' : `Abgeschlossen · ${count(progress.quests, 'Quest', 'Quests')}`;
  }
  const end = mission.due_on === null ? null : `bis ${dayLabel(mission.due_on, today)}`;
  return [end, progressLine(progress)].filter((part) => part !== null).join(' · ');
}

export interface MissionOption {
  readonly id: string;
  readonly title: string;
  readonly campaign: string | null;
  readonly lens: LensId;
}

/**
 * Wahl der Mission in der Schnellerfassung und in den Details (Punkte 7 und 8): die aktiven Missionen
 * in der Reihenfolge ihrer Kampagnen, danach die ohne Kampagne. `current` bleibt wählbar, auch wenn
 * sie abgeschlossen ist.
 */
export function missionOptions(
  missions: readonly MissionRow[],
  campaigns: readonly CampaignRow[],
  current: string | null = null,
): MissionOption[] {
  const ordered = orderCampaigns(campaigns);
  const wanted = (mission: MissionRow) => mission.status === 'active' || mission.id === current;
  const options: MissionOption[] = [];
  for (const campaign of ordered) {
    for (const mission of missionsOf(campaign.id, missions).filter(wanted)) {
      options.push({ id: mission.id, title: mission.title, campaign: campaign.title, lens: lensOfCampaign(campaign) });
    }
  }
  for (const mission of orphanMissions(missions, campaigns).filter(wanted)) {
    options.push({ id: mission.id, title: mission.title, campaign: null, lens: 'general' });
  }
  return options;
}

/** Kampagne und Mission einer Quest für die Kopfzeile der Details; `null`, wenn die Mission fehlt. */
export function missionPath(
  missionId: string | null,
  missions: readonly MissionRow[],
  campaigns: readonly CampaignRow[],
): { readonly mission: MissionRow; readonly campaign: CampaignRow | null } | null {
  const mission = missionId === null ? undefined : missions.find((candidate) => candidate.id === missionId);
  if (mission === undefined || mission.status === 'archived') {
    return null;
  }
  return { mission, campaign: campaigns.find((campaign) => campaign.id === mission.campaign_id) ?? null };
}
