import { describe, expect, it } from 'vitest';
import { groupOf, groupQuests } from '../src/quests/groups';
import { dayLabel, dueLabel, priorityLabel, recurrenceLabel } from '../src/quests/labels';
import type { QuestRow } from '../src/quests/rows';

// Samstag, 19. Dezember 2026; die Woche endet am Sonntag, 20. Dezember.
const TODAY = '2026-12-19';

let next = 0;
function quest(overrides: Partial<QuestRow> = {}): QuestRow {
  next += 1;
  return {
    id: `q${next}`,
    title: `Quest ${next}`,
    lens: 'general',
    status: 'open',
    priority: 0,
    due_on: null,
    due_at: null,
    due_tz: null,
    recurrence_rule: null,
    payload: '{"v":1}',
    mission_id: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

describe('Gruppen der Quest-Liste', () => {
  it('ordnet nach Termin, Wiederholung und Status', () => {
    expect(groupOf(quest({ due_on: '2026-12-18' }), TODAY)).toBe('overdue');
    expect(groupOf(quest({ due_on: TODAY }), TODAY)).toBe('today');
    expect(groupOf(quest({ due_on: '2026-12-20' }), TODAY)).toBe('week');
    expect(groupOf(quest({ due_on: '2026-12-21' }), TODAY)).toBe('later');
    expect(groupOf(quest(), TODAY)).toBe('someday');
    expect(groupOf(quest({ due_on: '2026-12-18', recurrence_rule: 'FREQ=DAILY' }), TODAY)).toBe('recurring');
    expect(groupOf(quest({ status: 'done', due_on: '2026-12-18' }), TODAY)).toBe('done');
  });

  it('reicht „Diese Woche“ bis Sonntag', () => {
    const monday = '2026-12-14';
    expect(groupOf(quest({ due_on: '2026-12-20' }), monday)).toBe('week');
    expect(groupOf(quest({ due_on: '2026-12-21' }), monday)).toBe('later');
  });

  it('lässt Archiviertes und leere Gruppen weg und filtert nach Bereich', () => {
    const quests = [
      quest({ title: 'Push Day', lens: 'fitness', due_on: TODAY }),
      quest({ title: 'Bug', lens: 'dev', due_on: TODAY }),
      quest({ title: 'Alt', status: 'archived' }),
    ];
    expect(groupQuests(quests, TODAY).map((group) => group.id)).toEqual(['today']);
    expect(groupQuests(quests, TODAY, 'fitness')[0]!.quests.map((row) => row.title)).toEqual(['Push Day']);
    expect(groupQuests(quests, TODAY, 'knowledge')).toEqual([]);
  });

  it('sortiert nach Termin, Uhrzeit, Priorität und Titel', () => {
    const quests = [
      quest({ title: 'b', due_on: '2026-12-20' }),
      quest({ title: 'a', due_on: '2026-12-20' }),
      quest({ title: 'wichtig', due_on: '2026-12-20', priority: 3 }),
      quest({ title: 'früher', due_on: '2026-12-20', due_at: '2026-12-20T07:00:00.000Z', due_tz: 'Europe/Berlin' }),
    ];
    // Ganztägige Aufgaben stehen vor Terminen desselben Tages, weil ihr Zeitpunkt leer ist.
    expect(groupQuests(quests, TODAY)[0]!.quests.map((row) => row.title)).toEqual(['wichtig', 'a', 'b', 'früher']);
  });

  it('zeigt erledigte zuletzt geänderte zuerst', () => {
    const quests = [
      quest({ title: 'älter', status: 'done', updated_at: '2026-12-18T10:00:00.000Z' }),
      quest({ title: 'neuer', status: 'done', updated_at: '2026-12-19T10:00:00.000Z' }),
    ];
    expect(groupQuests(quests, TODAY)[0]!.quests.map((row) => row.title)).toEqual(['neuer', 'älter']);
  });
});

describe('Beschriftungen', () => {
  it('nennt Tage relativ zu heute', () => {
    expect(dayLabel(TODAY, TODAY)).toBe('heute');
    expect(dayLabel('2026-12-20', TODAY)).toBe('morgen');
    expect(dayLabel('2026-12-18', TODAY)).toBe('gestern');
    expect(dayLabel('2026-12-22', TODAY)).toBe('Di, 22.12.');
    expect(dayLabel('2027-01-30', TODAY)).toBe('30.1.2027');
    expect(dayLabel('2026-12-31', TODAY)).toBe('31.12.');
  });

  it('zeigt Termine in ihrer Zone', () => {
    expect(dueLabel({ due_on: '2026-12-20', due_at: '2026-12-20T17:00:00.000Z', due_tz: 'Europe/Berlin' }, TODAY)).toBe('morgen, 18:00');
    expect(dueLabel({ due_on: null, due_at: null, due_tz: null }, TODAY)).toBeNull();
  });

  it('beschreibt Wiederholungen', () => {
    expect(recurrenceLabel('FREQ=DAILY')).toBe('täglich');
    expect(recurrenceLabel('FREQ=DAILY;INTERVAL=2')).toBe('alle 2 Tage');
    expect(recurrenceLabel('FREQ=WEEKLY;BYDAY=SU')).toBe('sonntags');
    expect(recurrenceLabel('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')).toBe('werktags');
    expect(recurrenceLabel('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH')).toBe('Mo, Do, alle 2 Wochen');
    expect(recurrenceLabel('FREQ=MONTHLY')).toBe('monatlich');
    expect(recurrenceLabel('FREQ=HOURLY')).toBe('wiederkehrend');
    expect(recurrenceLabel(null)).toBeNull();
  });

  it('nennt die höchste Priorität P1', () => {
    expect(priorityLabel(3)).toBe('P1');
    expect(priorityLabel(1)).toBe('P3');
    expect(priorityLabel(0)).toBeNull();
  });
});
