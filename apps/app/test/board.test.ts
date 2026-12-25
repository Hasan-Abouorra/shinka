import { captureQuest, type LensId } from '@shinka/lenses';
import { describe, expect, it } from 'vitest';
import { boardColumns, dayOfInstant, recentlyDone } from '../src/quests/board';
import { statusLabel } from '../src/quests/labels';
import { matches, paletteEntries, stepSelection } from '../src/quests/palette';
import { todayProgress, type CompletionEventRow } from '../src/quests/progress';
import type { QuestRow } from '../src/quests/rows';

// Samstag, 19. Dezember 2026, in Berlin.
const TODAY = '2026-12-19';
const ZONE = 'Europe/Berlin';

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

const titlesOf = (columns: ReturnType<typeof boardColumns>) => Object.fromEntries(columns.map((column) => [column.status, column.quests.map((q) => q.title)]));

describe('Spalten des Boards', () => {
  it('ordnet nach Status, mit Backlog als open', () => {
    const columns = boardColumns(
      [
        quest({ title: 'Backlog', status: 'open' }),
        quest({ title: 'Aktiv', status: 'active' }),
        quest({ title: 'Review', status: 'review' }),
        quest({ title: 'Fertig', status: 'done', updated_at: '2026-12-19T08:00:00.000Z' }),
      ],
      TODAY,
      ZONE,
    );
    expect(columns.map((column) => column.title)).toEqual(['Backlog', 'Aktiv', 'Review', 'Fertig']);
    expect(titlesOf(columns)).toEqual({ open: ['Backlog'], active: ['Aktiv'], review: ['Review'], done: ['Fertig'] });
  });

  it('lässt wiederkehrende und archivierte Quests weg', () => {
    const columns = boardColumns(
      [quest({ title: 'Meditation', recurrence_rule: 'FREQ=DAILY' }), quest({ title: 'Alt', status: 'archived' }), quest({ title: 'Bleibt' })],
      TODAY,
      ZONE,
    );
    expect(titlesOf(columns)).toEqual({ open: ['Bleibt'], active: [], review: [], done: [] });
  });

  it('zeigt unter Fertig nur die letzten sieben Tage, die neueste zuerst', () => {
    const columns = boardColumns(
      [
        quest({ title: 'vor sieben Tagen', status: 'done', updated_at: '2026-12-13T10:00:00.000Z' }),
        quest({ title: 'vor acht Tagen', status: 'done', updated_at: '2026-12-12T10:00:00.000Z' }),
        quest({ title: 'heute', status: 'done', updated_at: '2026-12-19T10:00:00.000Z' }),
        quest({ title: 'ohne Zeitpunkt', status: 'done' }),
      ],
      TODAY,
      ZONE,
    );
    expect(titlesOf(columns).done).toEqual(['heute', 'vor sieben Tagen']);
  });

  it('nimmt den Tag in der Zone des Profils', () => {
    // 22:30 UTC am 12. ist in Berlin schon der 13. und damit noch in den sieben Tagen.
    expect(recentlyDone(quest({ status: 'done', updated_at: '2026-12-12T23:30:00.000Z' }), TODAY, ZONE)).toBe(true);
    expect(recentlyDone(quest({ status: 'done', updated_at: '2026-12-12T23:30:00.000Z' }), TODAY, 'UTC')).toBe(false);
  });

  it('liest Zeitpunkte aus PowerSync und der Datenbank', () => {
    expect(dayOfInstant('2026-12-19T22:30:00.123456Z', ZONE)).toBe('2026-12-19');
    expect(dayOfInstant('2026-12-19 23:30:00.123456Z', ZONE)).toBe('2026-12-20');
    expect(dayOfInstant('2026-12-19T23:30:00', ZONE)).toBe('2026-12-20');
    expect(dayOfInstant('2026-12-19T12:00:00+01:00', ZONE)).toBe('2026-12-19');
    expect(dayOfInstant(null, ZONE)).toBeNull();
    expect(dayOfInstant('kein Datum', ZONE)).toBeNull();
  });

  it('sortiert offene Spalten nach Termin, Priorität und Titel und filtert nach Bereich', () => {
    const columns = boardColumns(
      [
        quest({ title: 'später', lens: 'dev', due_on: '2026-12-24' }),
        quest({ title: 'ohne Termin', lens: 'dev' }),
        quest({ title: 'B wichtig', lens: 'dev', due_on: '2026-12-20', priority: 3 }),
        quest({ title: 'A', lens: 'dev', due_on: '2026-12-20' }),
        quest({ title: 'Fitness', lens: 'fitness' }),
      ],
      TODAY,
      ZONE,
      'dev',
    );
    expect(titlesOf(columns).open).toEqual(['B wichtig', 'A', 'später', 'ohne Termin']);
  });

  it('benennt den Status in Worten', () => {
    expect(['open', 'active', 'review', 'done', 'archived', 'anders'].map(statusLabel)).toEqual([
      'Backlog',
      'Aktiv',
      'Review',
      'Erledigt',
      'Archiviert',
      'anders',
    ]);
  });
});

describe('Tagesfortschritt', () => {
  const completed = (questId: string, occurrence: string, day = TODAY): CompletionEventRow => ({
    type: 'quest.completed',
    local_day: day,
    dedup_key: `quest.completed:${questId}:${occurrence}`,
    payload: JSON.stringify({ v: 1, questId, occurrence }),
  });

  it('zählt heute abgehakte Termine und offene Quests bis heute', () => {
    const done = quest({ status: 'done' });
    const recurring = quest({ recurrence_rule: 'FREQ=DAILY', due_on: '2026-12-20' });
    const quests = [
      done,
      recurring,
      quest({ due_on: TODAY }),
      quest({ due_on: '2026-12-17', status: 'active' }),
      quest({ due_on: '2026-12-20' }),
      quest({ due_on: TODAY, status: 'archived' }),
      quest(),
    ];
    const events = [completed(done.id, 'once'), completed(recurring.id, TODAY), completed('q-weg', 'once'), completed(done.id, 'once', '2026-12-18')];
    expect(todayProgress(quests, events, TODAY)).toEqual({ done: 3, total: 5 });
  });

  it('zählt eine wieder geöffnete Quest nicht als erledigt', () => {
    const reopened = quest({ status: 'open', due_on: TODAY });
    expect(todayProgress([reopened], [completed(reopened.id, 'once')], TODAY)).toEqual({ done: 0, total: 1 });
  });

  it('zählt einen Termin einmal, auch wenn er lokal noch doppelt vorliegt', () => {
    const done = quest({ status: 'done' });
    expect(todayProgress([done], [completed(done.id, 'once'), completed(done.id, 'once')], TODAY)).toEqual({ done: 1, total: 1 });
  });

  it('ist ohne Quests leer', () => {
    expect(todayProgress([], [], TODAY)).toEqual({ done: 0, total: 0 });
  });
});

describe('Befehlspalette', () => {
  const detect = (input: string, lens?: LensId) => captureQuest(input, { today: TODAY, ...(lens === undefined ? {} : { lens }) });

  it('zeigt ohne Text die Befehle', () => {
    expect(paletteEntries('', [], detect).map((entry) => entry.key)).toEqual(['go-home', 'go-list', 'go-board', 'go-capture']);
  });

  it('legt mit dem erkannten Bereich an', () => {
    const [first] = paletteEntries('Bankdrücken 4x8 mit 80 kg morgen', [], detect);
    expect(first).toMatchObject({ kind: 'create', key: 'create-fitness', lens: 'fitness', chosen: null, title: 'Bankdrücken' });
  });

  it('bietet bei Unsicherheit den zweiten Vorschlag als eigene Wahl an', () => {
    expect(detect('Code Review Buch lesen')).toMatchObject({ decision: 'suggest', suggestions: ['dev', 'knowledge'] });
    const entries = paletteEntries('Code Review Buch lesen', [], detect).filter((entry) => entry.kind === 'create');
    expect(entries).toEqual([
      expect.objectContaining({ key: 'create-dev', lens: 'dev', chosen: null }),
      expect.objectContaining({ key: 'create-knowledge', lens: 'knowledge', chosen: 'knowledge' }),
    ]);
  });

  it('bietet ohne erkannten Bereich nur Allgemein an', () => {
    const entries = paletteEntries('Rasen mähen', [], detect).filter((entry) => entry.kind === 'create');
    expect(entries).toEqual([expect.objectContaining({ lens: 'general', chosen: null, title: 'Rasen mähen' })]);
  });

  it('legt Sprach-Quests bis Schritt 6 als allgemeine an', () => {
    const [first] = paletteEntries('20 Kanji wiederholen', [], detect);
    expect(first).toMatchObject({ kind: 'create', lens: 'general', pendingLens: 'language' });
  });

  it('findet Quests nach allen Wörtern, offene zuerst und ohne archivierte', () => {
    const entries = paletteEntries(
      'push day',
      [
        quest({ title: 'Push Day', status: 'done' }),
        quest({ title: 'Push Day schwer' }),
        quest({ title: 'Pull Day' }),
        quest({ title: 'Push Day alt', status: 'archived' }),
      ],
      detect,
    ).filter((entry) => entry.kind === 'open');
    expect(entries.map((entry) => (entry.kind === 'open' ? entry.quest.title : ''))).toEqual(['Push Day schwer', 'Push Day']);
  });

  it('zeigt höchstens fünf gefundene Quests', () => {
    const quests = Array.from({ length: 8 }, (_, index) => quest({ title: `Lesen ${index}` }));
    expect(paletteEntries('lesen', quests, detect).filter((entry) => entry.kind === 'open')).toHaveLength(5);
  });

  it('findet Befehle über ihre Wörter', () => {
    expect(paletteEntries('board', [], detect).filter((entry) => entry.kind === 'go').map((entry) => entry.key)).toEqual(['go-board']);
    expect(matches('Quests als Board kanban', 'KANBAN')).toBe(true);
    expect(matches('Quests als Board', '   ')).toBe(false);
  });
});

describe('Navigation mit J und K', () => {
  const order = ['a', 'b', 'c'];

  it('beginnt vorne oder hinten und bleibt an den Enden stehen', () => {
    expect(stepSelection(order, null, 1)).toBe('a');
    expect(stepSelection(order, null, -1)).toBe('c');
    expect(stepSelection(order, 'a', 1)).toBe('b');
    expect(stepSelection(order, 'c', 1)).toBe('c');
    expect(stepSelection(order, 'a', -1)).toBe('a');
    expect(stepSelection(order, 'weg', 1)).toBe('a');
    expect(stepSelection([], 'a', 1)).toBeNull();
  });
});
