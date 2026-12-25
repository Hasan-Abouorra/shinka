import type { AnyDomainEvent } from '@shinka/core';
import { useMemo } from 'react';
import { usePreferences } from '../account/preferences';
import { todayIn, useProfile } from '../account/profile';
import { HOME_EVENTS, toEvent, type EventRow } from '../home/events';
import { activeDaysOf, restDaysFrom, rhythmView } from '../home/week';
import { ALL_SETS, loggedSetOf, type FitnessItemRow } from '../lenses/fitness/data';
import { useRows, useRowsState } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { CAMPAIGNS, LEARNED_WORDS, MISSION_COUNTS, MISSIONS, orderCampaigns, type CampaignRow, type MissionCount, type MissionRow } from './data';
import type { GoalFacts } from './goals';

/** Kampagnen, Missionen und die Quests je Mission, wie alle Screens der Kampagnen sie brauchen (ADR 0037). */
export interface CampaignData {
  /** In der Reihenfolge des Anlegens. */
  readonly campaigns: readonly CampaignRow[];
  readonly missions: readonly MissionRow[];
  readonly counts: ReadonlyMap<string, MissionCount>;
  /** Erst wenn alle drei Abfragen geantwortet haben; davor zeigt kein Screen „nicht gefunden“. */
  readonly loaded: boolean;
}

export function useCampaignData(client: SyncClient): CampaignData {
  const campaigns = useRowsState<CampaignRow>(client.database, CAMPAIGNS);
  const missions = useRowsState<MissionRow>(client.database, MISSIONS);
  const counts = useRowsState<MissionCount>(client.database, MISSION_COUNTS);
  return useMemo(
    () => ({
      campaigns: orderCampaigns(campaigns.rows),
      missions: missions.rows,
      counts: new Map(counts.rows.map((count) => [count.mission_id, count])),
      loaded: campaigns.loaded && missions.loaded && counts.loaded,
    }),
    [campaigns.rows, campaigns.loaded, missions.rows, missions.loaded, counts.rows, counts.loaded],
  );
}

function isPresent<T>(value: T | null): value is T {
  return value !== null;
}

/**
 * Was die Ziele messen (ADR 0038): alle Sätze, gelernte Wörter je Sprache und die Serie des Wochenrhythmus aus den
 * übergebenen Ereignissen. In den Tabs kommen die Ereignisse aus `useEvents`, außerhalb liest {@link useGoalFactsAlone}
 * sie selbst.
 */
export function useGoalFacts(client: SyncClient, events: readonly AnyDomainEvent[]): GoalFacts {
  const profile = useProfile(client);
  const { weeklyTarget } = usePreferences();
  const setRows = useRows<FitnessItemRow>(client.database, ALL_SETS);
  const learnedRows = useRows<{ language_id: string; learned: number }>(client.database, LEARNED_WORDS);
  const today = todayIn(profile.timeZone);
  const sets = useMemo(() => setRows.map(loggedSetOf).filter(isPresent), [setRows]);
  const learnedWords = useMemo(() => new Map(learnedRows.map((row) => [row.language_id, Number(row.learned)])), [learnedRows]);
  const streak = useMemo(
    () => rhythmView({ today, activeDays: activeDaysOf(events), restDays: restDaysFrom(events), target: weeklyTarget }).streak,
    [today, events, weeklyTarget],
  );
  return useMemo(() => ({ sets, learnedWords, streak }), [sets, learnedWords, streak]);
}

/** Wie {@link useGoalFacts}, mit eigener Abfrage der Ereignisse für Screens außerhalb der Tabs. */
export function useGoalFactsAlone(client: SyncClient): GoalFacts {
  const rows = useRows<EventRow>(client.database, HOME_EVENTS);
  const events = useMemo(
    () => rows.map((row) => toEvent(row, client.session.userId)).filter(isPresent),
    [rows, client.session.userId],
  );
  return useGoalFacts(client, events);
}
