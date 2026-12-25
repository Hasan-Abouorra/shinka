import { STATS, type StatId } from '@shinka/core';
import { STEADY_TITLE } from '../progress/progress';
import { byCreatedTime } from './arcs';
import { isDone, statOf, type CampaignRow } from './data';

/**
 * Belohnungen aus Kampagnen (ADR 0040): Emblem, Titel und Lichtmotiv. Freigeschaltet ist, was abgeschlossene
 * Kampagnen hergeben; gespeichert wird nur die Wahl im Profil. Rein und ohne React.
 */

/** „steady“ ist „Der Beständige“ aus den Erfolgen (ADR 0029), die übrigen Schlüssel sind die Bereiche. */
export type TitleKey = 'steady' | StatId;

export const TITLE_KEYS: readonly TitleKey[] = ['steady', ...STATS];

/** Titel, die die erste abgeschlossene Kampagne eines Bereichs freischaltet (Punkt 3). */
export const CAMPAIGN_TITLES: Readonly<Record<StatId, string>> = {
  DEV: 'Der Baumeister',
  FIT: 'Der Unermüdliche',
  LNG: 'Der Vielsprachige',
  KNW: 'Der Gelehrte',
  GRW: 'Der Gefestigte',
};

/** Namen der Lichtmotive, je nach Bereich (Punkt 4). */
export const LIGHT_NAMES: Readonly<Record<StatId, string>> = {
  DEV: 'Licht des Bauens',
  FIT: 'Licht der Schmiede',
  LNG: 'Licht der Sprachen',
  KNW: 'Licht des Wissens',
  GRW: 'Licht des Wachsens',
};

export interface Emblem {
  readonly campaignId: string;
  readonly title: string;
  readonly stat: StatId | null;
}

export interface TitleOption {
  readonly key: TitleKey;
  readonly title: string;
}

/** Ein Emblem je abgeschlossener Kampagne, in der Reihenfolge des Anlegens (Punkte 1 und 2). */
export function emblemsOf(campaigns: readonly CampaignRow[]): Emblem[] {
  return campaigns
    .filter(isDone)
    .sort(byCreatedTime)
    .map((campaign) => ({ campaignId: campaign.id, title: campaign.title, stat: statOf(campaign.stat) }));
}

/** Bereiche mit mindestens einer abgeschlossenen Kampagne, in der Reihenfolge der Bereiche (Punkte 3 und 4). */
export function unlockedStats(campaigns: readonly CampaignRow[]): StatId[] {
  const done = new Set(campaigns.filter(isDone).map((campaign) => statOf(campaign.stat)));
  return STATS.filter((stat) => done.has(stat));
}

/** Freigeschaltete Titel: „Der Beständige“ zuerst, dann die der Bereiche (Punkt 5). */
export function titleOptions(steady: boolean, stats: readonly StatId[]): TitleOption[] {
  return [
    ...(steady ? [{ key: 'steady' as const, title: STEADY_TITLE }] : []),
    ...stats.map((stat) => ({ key: stat, title: CAMPAIGN_TITLES[stat] })),
  ];
}

export function titleKeyOf(raw: string | null | undefined): TitleKey | null {
  return (TITLE_KEYS as readonly string[]).includes(raw ?? '') ? (raw as TitleKey) : null;
}

export function lightKeyOf(raw: string | null | undefined): StatId | null {
  return (STATS as readonly string[]).includes(raw ?? '') ? (raw as StatId) : null;
}

/**
 * Der Titel im Statusfenster: der gewählte, solange er freigeschaltet ist, sonst „Automatisch“, also der erste
 * freigeschaltete (Punkte 5 und 6); ohne Freischaltung keiner.
 */
export function chosenTitle(key: TitleKey | null, options: readonly TitleOption[]): string | null {
  return (options.find((option) => option.key === key) ?? options[0])?.title ?? null;
}

/** Das Lichtmotiv auf Home: das gewählte, solange es freigeschaltet ist, sonst keins (Punkte 4 bis 6). */
export function chosenLight(key: StatId | null, stats: readonly StatId[]): StatId | null {
  return key !== null && stats.includes(key) ? key : null;
}
