import type { AnyDomainEvent, StatId } from '@shinka/core';
import { describe, expect, it } from 'vitest';
import type { CampaignRow } from '../src/campaigns/data';
import {
  CAMPAIGN_TITLES,
  TITLE_KEYS,
  chosenLight,
  chosenTitle,
  emblemsOf,
  lightKeyOf,
  titleKeyOf,
  titleOptions,
  unlockedStats,
} from '../src/campaigns/rewards';
import { STEADY_TITLE, steadyUnlocked } from '../src/progress/progress';

function campaign(id: string, stat: string | null, status: string, created: string): CampaignRow {
  return { id, title: `Kampagne ${id}`, stat, goal: null, status, created_at: created };
}

let eventId = 0;
function completed(localDay: string, stat: StatId): AnyDomainEvent {
  eventId += 1;
  const questId = `q${eventId}`;
  return {
    id: `e${String(eventId).padStart(5, '0')}`,
    userId: 'u1',
    type: 'quest.completed',
    occurredAt: `${localDay}T12:00:00Z`,
    localDay,
    dedupKey: `quest.completed:${questId}:once`,
    payload: { v: 1, questId, occurrence: 'once', stat, effortMinutes: 0 },
  } as AnyDomainEvent;
}

describe('Was freischaltet (ADR 0040, Punkte 1 bis 4)', () => {
  const campaigns = [
    campaign('c', 'FIT', 'done', '2026-12-10T09:00:00.000Z'),
    campaign('a', 'DEV', 'active', '2026-12-01T09:00:00.000Z'),
    campaign('b', 'FIT', 'done', '2026-12-05 09:00:00.000000+00'),
    campaign('d', 'GRW', 'done', '2026-12-12T09:00:00.000Z'),
    campaign('e', 'unbekannt', 'done', '2026-12-13T09:00:00.000Z'),
  ];

  it('ein Emblem je abgeschlossener Kampagne, in der Reihenfolge des Anlegens', () => {
    expect(emblemsOf(campaigns)).toEqual([
      { campaignId: 'b', title: 'Kampagne b', stat: 'FIT' },
      { campaignId: 'c', title: 'Kampagne c', stat: 'FIT' },
      { campaignId: 'd', title: 'Kampagne d', stat: 'GRW' },
      { campaignId: 'e', title: 'Kampagne e', stat: null },
    ]);
    expect(emblemsOf([campaign('a', 'DEV', 'active', '2026-12-01T09:00:00.000Z')])).toEqual([]);
  });

  it('Titel und Lichter je Bereich mit abgeschlossener Kampagne, jeder Bereich einmal, in der Reihenfolge der Bereiche', () => {
    expect(unlockedStats(campaigns)).toEqual(['FIT', 'GRW']);
    expect(unlockedStats([{ ...campaigns[1]!, status: 'done' }, ...campaigns])).toEqual(['DEV', 'FIT', 'GRW']);
  });

  it('„Der Beständige“ steht vor den Titeln der Bereiche', () => {
    expect(titleOptions(true, ['FIT', 'GRW'])).toEqual([
      { key: 'steady', title: STEADY_TITLE },
      { key: 'FIT', title: 'Der Unermüdliche' },
      { key: 'GRW', title: 'Der Gefestigte' },
    ]);
    expect(titleOptions(false, ['DEV'])).toEqual([{ key: 'DEV', title: 'Der Baumeister' }]);
    expect(Object.values(CAMPAIGN_TITLES)).toEqual(['Der Baumeister', 'Der Unermüdliche', 'Der Vielsprachige', 'Der Gelehrte', 'Der Gefestigte']);
  });

  it('„Der Beständige“ nach acht Wochen in Folge im Wochenrhythmus, wie beim Erfolg', () => {
    const weeks = (count: number) =>
      Array.from({ length: count }, (_, week) => completed(new Date(Date.parse('2026-10-26T00:00:00Z') + week * 7 * 86_400_000).toISOString().slice(0, 10), 'DEV'));
    expect(steadyUnlocked(weeks(8), 1)).toBe(true);
    expect(steadyUnlocked(weeks(7), 1)).toBe(false);
    expect(steadyUnlocked(weeks(8), 2)).toBe(false);
  });
});

describe('Wahl im Profil (Punkte 5 und 6)', () => {
  const options = titleOptions(true, ['FIT', 'LNG']);

  it('der gewählte Titel, solange er freigeschaltet ist, sonst automatisch der erste', () => {
    expect(chosenTitle('LNG', options)).toBe('Der Vielsprachige');
    expect(chosenTitle(null, options)).toBe(STEADY_TITLE);
    expect(chosenTitle('KNW', options)).toBe(STEADY_TITLE);
    expect(chosenTitle('steady', titleOptions(false, ['FIT']))).toBe('Der Unermüdliche');
    expect(chosenTitle('FIT', [])).toBeNull();
  });

  it('das gewählte Licht, solange es freigeschaltet ist, sonst keins', () => {
    expect(chosenLight('FIT', ['FIT', 'LNG'])).toBe('FIT');
    expect(chosenLight('DEV', ['FIT', 'LNG'])).toBeNull();
    expect(chosenLight(null, ['FIT'])).toBeNull();
  });

  it('liest nur bekannte Schlüssel wie die Prüfung in V10', () => {
    expect(TITLE_KEYS).toEqual(['steady', 'DEV', 'FIT', 'LNG', 'KNW', 'GRW']);
    expect(titleKeyOf('steady')).toBe('steady');
    expect(titleKeyOf('FIT')).toBe('FIT');
    expect(titleKeyOf('fit')).toBeNull();
    expect(titleKeyOf(null)).toBeNull();
    expect(lightKeyOf('GRW')).toBe('GRW');
    expect(lightKeyOf('steady')).toBeNull();
    expect(lightKeyOf(undefined)).toBeNull();
  });
});
