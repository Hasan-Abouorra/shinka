import { useMemo } from 'react';
import { useRowsState } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { CAMPAIGNS, MISSION_COUNTS, MISSIONS, orderCampaigns, type CampaignRow, type MissionCount, type MissionRow } from './data';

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
