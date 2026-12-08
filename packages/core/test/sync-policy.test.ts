import { describe, expect, it } from 'vitest';
import {
  allowedOperations,
  FIELD_GROUPS,
  fieldGroupsAsProperties,
  policyOf,
  stampKeyOf,
  SYNC_TABLES,
  syncPoliciesAsProperties,
  syncProtocolAsProperties,
  UNSTAMPED_FIELDS,
} from '../src';

describe('Konfliktregeln je Tabelle', () => {
  it('führt Ereignisse und Lernprotokoll nur anhängend', () => {
    expect(policyOf('events')).toBe('append-only');
    expect(policyOf('review_logs')).toBe('append-only');
    expect(allowedOperations('append-only')).toEqual(['PUT']);
  });

  it('erlaubt einfache Felder zu setzen, zu ändern und zu löschen', () => {
    expect(policyOf('quests')).toBe('fields-lww');
    expect(allowedOperations('fields-lww')).toEqual(['PUT', 'PATCH', 'DELETE']);
  });

  it('lässt Geräte keine Server- oder Gerätetabellen hochladen', () => {
    expect(allowedOperations(policyOf('users') ?? 'local-only')).toEqual([]);
    expect(allowedOperations(policyOf('card_states') ?? 'server-managed')).toEqual([]);
  });

  it('kennt keine Tabellen außerhalb der Liste', () => {
    expect(policyOf('toString')).toBeUndefined();
    expect(policyOf('unknown_table')).toBeUndefined();
  });

  it('exportiert eine stabile, sortierte Liste für das Backend', () => {
    const lines = syncPoliciesAsProperties().trim().split('\n').slice(1);
    expect(lines).toHaveLength(Object.keys(SYNC_TABLES).length);
    expect([...lines].sort()).toEqual(lines);
    expect(lines).toContain('events=append-only');
  });
});

describe('Feldgruppen und Stempel', () => {
  it('lässt zusammengehörige Felder einen Stempel teilen', () => {
    expect(stampKeyOf('quests', 'due_at')).toBe('due');
    expect(stampKeyOf('quests', 'due_tz')).toBe('due');
    expect(stampKeyOf('quests', 'lens')).toBe('payload');
    expect(stampKeyOf('quest_items', 'kind')).toBe('payload');
    expect(stampKeyOf('quests', 'title')).toBe('title');
    expect(stampKeyOf('notes', 'body')).toBe('body');
  });

  it('ordnet jedes Feld höchstens einer Gruppe zu und stempelt Gruppenfelder', () => {
    for (const groups of Object.values(FIELD_GROUPS)) {
      const fields = Object.values(groups as Readonly<Record<string, readonly string[]>>).flat();
      expect(new Set(fields).size).toBe(fields.length);
      for (const field of fields) {
        expect(UNSTAMPED_FIELDS as readonly string[]).not.toContain(field);
      }
    }
  });

  it('führt Gruppen nur für Tabellen mit feldweiser Auflösung', () => {
    for (const table of Object.keys(FIELD_GROUPS)) {
      expect(policyOf(table)).toBe('fields-lww');
    }
  });

  it('exportiert Gruppen und Stempelregeln für das Backend', () => {
    expect(fieldGroupsAsProperties()).toContain('quests.due=due_on,due_at,due_tz');
    expect(syncProtocolAsProperties()).toContain('stamps.maxFutureSkewMs=300000');
    expect(syncProtocolAsProperties()).toContain('upload.statuses=APPLIED,DUPLICATE,IGNORED_DELETED,IGNORED_STALE,REJECTED');
  });

  it('hält Löschvermerke auf dem Server', () => {
    expect(policyOf('tombstones')).toBe('server-managed');
  });
});
