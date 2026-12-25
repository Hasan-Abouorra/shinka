import type { AnyDomainEvent } from '@shinka/core';
import { useMemo } from 'react';
import { usePreferences } from '../account/preferences';
import { todayIn, useProfile } from '../account/profile';
import { HOME_EVENTS, toEvent, type EventRow } from '../home/events';
import { activeDaysOf, restDaysFrom, rhythmView } from '../home/week';
import { ALL_SETS, loggedSetOf, type FitnessItemRow } from '../lenses/fitness/data';
import { useRows, useRowsState, useRowsWhile } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { FIRST_REVIEWS, QUEST_MISSIONS, firstReviewsByLanguage, weeklyArc, type ArcFacts, type ArcResult } from './arcs';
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

/** Die Ereignisse mit eigener Abfrage, für Screens außerhalb der Tabs, die `useEvents` nicht erreichen. */
export function useEventsAlone(client: SyncClient): readonly AnyDomainEvent[] {
  const rows = useRows<EventRow>(client.database, HOME_EVENTS);
  return useMemo(() => rows.map((row) => toEvent(row, client.session.userId)).filter(isPresent), [rows, client.session.userId]);
}

/** Wie {@link useGoalFacts}, mit eigener Abfrage der Ereignisse für Screens außerhalb der Tabs. */
export function useGoalFactsAlone(client: SyncClient): GoalFacts {
  return useGoalFacts(client, useEventsAlone(client));
}

const ARC_LANGUAGES = 'SELECT id, name, new_cards_per_day FROM languages';

/**
 * Der Arc dieser Woche (ADR 0039), nur bei „Voll“ und solange `active` gilt; sonst `null`, ebenso, bis die Kampagnen
 * geladen sind. Die Ereignisse kommen wie bei {@link useGoalFacts} vom Aufrufer.
 */
export function useWeeklyArc(client: SyncClient, events: readonly AnyDomainEvent[], today: string, active: boolean): ArcResult | null {
  const profile = useProfile(client);
  const { intensity, weeklyTarget } = usePreferences();
  const on = active && intensity === 'full';
  const campaigns = useRowsState<CampaignRow>(client.database, CAMPAIGNS);
  const missions = useRowsWhile<MissionRow>(on, client.database, MISSIONS);
  const setRows = useRowsWhile<FitnessItemRow>(on, client.database, ALL_SETS);
  const reviewRows = useRowsWhile<{ language_id: string; first_day: string | null }>(on, client.database, FIRST_REVIEWS);
  const languageRows = useRowsWhile<{ id: string; name: string; new_cards_per_day: number | null }>(on, client.database, ARC_LANGUAGES);
  const questRows = useRowsWhile<{ id: string; mission_id: string }>(on, client.database, QUEST_MISSIONS);
  const facts = useMemo((): ArcFacts => {
    const exerciseOfSet = new Map(
      setRows
        .map(loggedSetOf)
        .filter(isPresent)
        .map((set) => [set.id, set.exercise]),
    );
    const setDays: { exercise: string; day: string }[] = [];
    const completions: { questId: string; day: string }[] = [];
    for (const event of events) {
      if (event.type === 'fitness.set_logged') {
        const exercise = exerciseOfSet.get(event.payload.itemId);
        if (exercise !== undefined) {
          setDays.push({ exercise, day: event.localDay });
        }
      } else if (event.type === 'quest.completed') {
        completions.push({ questId: event.payload.questId, day: event.localDay });
      }
    }
    const rhythm = rhythmView({ today, activeDays: activeDaysOf(events), restDays: restDaysFrom(events), target: weeklyTarget });
    return {
      setDays,
      firstReviews: firstReviewsByLanguage(reviewRows),
      languages: new Map(languageRows.map((row) => [row.id, { name: row.name, newCardsPerDay: Number(row.new_cards_per_day ?? 0) }])),
      rhythm: { counted: rhythm.counted, target: rhythm.target },
      completions,
      missionOfQuest: new Map(questRows.map((row) => [row.id, row.mission_id])),
      missions,
    };
  }, [setRows, events, today, weeklyTarget, reviewRows, languageRows, questRows, missions]);
  return useMemo(
    () => (on && campaigns.loaded ? weeklyArc(campaigns.rows, facts, today, profile.timeZone) : null),
    [on, campaigns.loaded, campaigns.rows, facts, today, profile.timeZone],
  );
}
