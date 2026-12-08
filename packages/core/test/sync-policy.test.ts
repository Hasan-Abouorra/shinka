import { describe, expect, it } from 'vitest';
import { allowedOperations, policyOf, SYNC_TABLES, syncPoliciesAsProperties } from '../src';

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
