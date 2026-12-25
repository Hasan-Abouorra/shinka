import type { StatId } from '@shinka/core';
import type { LocalWriter } from '@shinka/sync';
import { titleOf, type MissionRow } from './data';

/**
 * Schreiboperationen der Kampagnen und Missionen (ADR 0037). Wie alle Änderungen gehen sie über den Writer
 * mit Feldstempeln; zwei Geräte können also verschiedene Felder derselben Mission ändern.
 */

function requireTitle(input: string): string {
  const title = titleOf(input);
  if (title === null) {
    throw new RangeError('Der Titel braucht 1 bis 200 Zeichen.');
  }
  return title;
}

export async function createCampaign(writer: LocalWriter, title: string, stat: StatId): Promise<string> {
  return writer.insert('campaigns', { title: requireTitle(title), stat });
}

export async function renameCampaign(writer: LocalWriter, id: string, title: string): Promise<void> {
  await writer.update('campaigns', id, { title: requireTitle(title) });
}

export async function setCampaignStat(writer: LocalWriter, id: string, stat: StatId): Promise<void> {
  await writer.update('campaigns', id, { stat });
}

/**
 * Löscht die Kampagne mit ihren Missionen (Punkt 5). Die Quests schreibt die App nicht um: Die Datenbank leert
 * ihre Mission beim Löschen, und so bleibt eine neue Zuordnung von einem anderen Gerät bestehen (Punkt 10).
 */
export async function deleteCampaign(writer: LocalWriter, id: string, missions: readonly MissionRow[]): Promise<void> {
  for (const mission of missions.filter((candidate) => candidate.campaign_id === id)) {
    await writer.remove('missions', mission.id);
  }
  await writer.remove('campaigns', id);
}

export async function createMission(writer: LocalWriter, campaignId: string, title: string): Promise<string> {
  return writer.insert('missions', { campaign_id: campaignId, title: requireTitle(title), status: 'active' });
}

export async function renameMission(writer: LocalWriter, id: string, title: string): Promise<void> {
  await writer.update('missions', id, { title: requireTitle(title) });
}

/** Ende einer Mission als Tag; `null` entfernt es. */
export async function setMissionEnd(writer: LocalWriter, id: string, day: string | null): Promise<void> {
  await writer.update('missions', id, { due_on: day });
}

export async function completeMission(writer: LocalWriter, id: string): Promise<void> {
  await writer.update('missions', id, { status: 'done' });
}

export async function reopenMission(writer: LocalWriter, id: string): Promise<void> {
  await writer.update('missions', id, { status: 'active' });
}

export async function moveMission(writer: LocalWriter, id: string, campaignId: string): Promise<void> {
  await writer.update('missions', id, { campaign_id: campaignId });
}

/** Löscht nur die Mission; ihre Quests bleiben (Punkte 6 und 10). */
export async function deleteMission(writer: LocalWriter, id: string): Promise<void> {
  await writer.remove('missions', id);
}

/** Ordnet eine Quest einer Mission zu; `null` nimmt sie heraus. */
export async function assignQuest(writer: LocalWriter, questId: string, missionId: string | null): Promise<void> {
  await writer.update('quests', questId, { mission_id: missionId });
}
