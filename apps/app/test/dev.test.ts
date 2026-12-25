import { describe, expect, it } from 'vitest';
import type { LocalWriter, RowValues } from '@shinka/sync';
import { bugPayloadOf, bugsOf, devMetaOf, setStepDone, stepsOf, updateDevMeta, type DevItemRow } from '../src/lenses/dev/data';
import { completeQuestRow, moveQuestRow } from '../src/quests/actions';
import type { QuestRow } from '../src/quests/rows';
import { environmentLabel, fieldsOfMeta, parseMetaFields, pullRequestLabel } from '../src/lenses/dev/meta';
import { elapsedMinutes, focusShare, isFocusOver, pauseFocus, remainingMs, resumeFocus, startFocus } from '../src/focus/focus';
import { itemsLabel } from '../src/quests/rows';

const T0 = Date.UTC(2026, 11, 20, 18, 0);
const QUEST = '0193d0b0-0000-7000-8000-000000000001';

describe('Fokus-Session', () => {
  it('läuft vom gespeicherten Ende aus und stimmt nach einer Zeit ohne Ticks', () => {
    const session = startFocus(QUEST, 'Login-Flow', 25, T0);
    expect(session).toMatchObject({ totalSeconds: 1500, endsAt: T0 + 1_500_000 });
    expect(remainingMs(session, T0 + 600_000)).toBe(900_000);
    expect(elapsedMinutes(session, T0 + 600_000)).toBe(10);
    expect(focusShare(session, T0 + 750_000)).toBe(0.5);
    expect(isFocusOver(session, T0 + 1_499_999)).toBe(false);
    expect(isFocusOver(session, T0 + 1_500_000)).toBe(true);
  });

  it('hält beim Pausieren die Restzeit fest; Pausen zählen nicht als Fokus', () => {
    const paused = pauseFocus(startFocus(QUEST, 'Login-Flow', 25, T0), T0 + 300_000);
    expect(paused.endsAt).toBeNull();
    // Zehn Minuten Pause ändern nichts.
    expect(remainingMs(paused, T0 + 900_000)).toBe(1_200_000);
    expect(isFocusOver(paused, T0 + 99_000_000)).toBe(false);
    const resumed = resumeFocus(paused, T0 + 900_000);
    expect(resumed.endsAt).toBe(T0 + 900_000 + 1_200_000);
    expect(elapsedMinutes(resumed, T0 + 960_000)).toBe(6);
    expect(pauseFocus(paused, T0)).toBe(paused);
    expect(resumeFocus(resumed, T0)).toBe(resumed);
  });

  it('zeigt mit einer Zeit von vor dem Start oder vor „Weiter“ nie mehr als den Abschnitt', () => {
    const session = startFocus(QUEST, 'Login-Flow', 25, T0);
    expect(remainingMs(session, T0 - 18_000)).toBe(1_500_000);
    const resumed = resumeFocus(pauseFocus(session, T0 + 300_000), T0 + 900_000);
    expect(remainingMs(resumed, T0 + 300_000)).toBe(1_200_000);
    expect(elapsedMinutes(resumed, T0 + 300_000)).toBe(5);
  });

  it('zählt weniger als eine Minute als 0', () => {
    expect(elapsedMinutes(startFocus(QUEST, 'Login-Flow', 50, T0), T0 + 59_999)).toBe(0);
  });
});

function row(id: string, kind: string, payload: unknown, done = false, position = 0): DevItemRow {
  return { id, kind, position, done: done ? 1 : 0, payload: JSON.stringify(payload) };
}

describe('Schritte und Bugs', () => {
  it('liest Schritte und ordnet Bugs: offene zuerst nach Schwere, behobene danach', () => {
    const rows = [
      row('s1', 'step', { v: 1, title: 'Tests schreiben' }, true, 0),
      row('s2', 'step', { v: 1, title: '' }, false, 1),
      row('b1', 'bug', { v: 1, title: 'Hängt offline', severity: 'P2' }, false, 0),
      row('b2', 'bug', { v: 1, title: 'Absturz beim Start', severity: 'P1', reproSteps: '1. App öffnen' }, false, 1),
      row('b3', 'bug', { v: 1, title: 'Tippfehler', severity: 'P1' }, true, 2),
    ];
    expect(stepsOf(rows)).toEqual([{ id: 's1', title: 'Tests schreiben', done: true, position: 0 }]);
    expect(bugsOf(rows).map((bug) => [bug.id, bug.severity, bug.fixed])).toEqual([
      ['b2', 'P1', false],
      ['b1', 'P2', false],
      ['b3', 'P1', true],
    ]);
    expect(bugsOf(rows)[0]!.reproSteps).toBe('1. App öffnen');
  });

  it('prüft eine Meldung und sagt, was fehlt', () => {
    expect(bugPayloadOf({ title: '  Login   hängt ', severity: 'P1', reproSteps: '' })).toEqual({
      ok: true,
      payload: { v: 1, title: 'Login hängt', severity: 'P1' },
    });
    expect(bugPayloadOf({ title: 'Login', severity: 'P3', reproSteps: ' 1. Offline gehen\n2. Anmelden ' })).toMatchObject({
      ok: true,
      payload: { reproSteps: '1. Offline gehen\n2. Anmelden' },
    });
    expect(bugPayloadOf({ title: ' ', severity: 'P2', reproSteps: '' })).toEqual({ ok: false, message: 'Beschreib den Bug in einer Zeile.' });
    expect(bugPayloadOf({ title: 'Lang', severity: 'P2', reproSteps: 'x'.repeat(4001) })).toMatchObject({ ok: false });
  });
});

describe('Branch, PR, Umgebung und Story Points', () => {
  it('liest die Nutzlast der Quest und schreibt das Formular zurück', () => {
    const meta = devMetaOf({ payload: JSON.stringify({ v: 1, branch: 'feat/login', storyPoints: 5 }) });
    expect(meta).toEqual({ branch: 'feat/login', pullRequestUrl: null, environment: null, storyPoints: 5 });
    expect(fieldsOfMeta(meta)).toEqual({ branch: 'feat/login', pullRequestUrl: '', environment: null, storyPoints: '5' });
    expect(devMetaOf({ payload: null })).toEqual({ branch: null, pullRequestUrl: null, environment: null, storyPoints: null });
  });

  it('nimmt leere Felder als nicht angegeben und prüft Link und Punkte', () => {
    expect(parseMetaFields({ branch: ' feat/login ', pullRequestUrl: 'https://github.com/a/b/pull/7', environment: 'preview', storyPoints: '8' })).toEqual({
      ok: true,
      meta: { branch: 'feat/login', pullRequestUrl: 'https://github.com/a/b/pull/7', environment: 'preview', storyPoints: 8 },
    });
    expect(parseMetaFields({ branch: '', pullRequestUrl: '', environment: null, storyPoints: '' })).toEqual({
      ok: true,
      meta: { branch: null, pullRequestUrl: null, environment: null, storyPoints: null },
    });
    expect(parseMetaFields({ branch: '', pullRequestUrl: 'http://github.com/a/b/pull/7', environment: null, storyPoints: '' })).toMatchObject({ ok: false, message: expect.stringContaining('https://') });
    expect(parseMetaFields({ branch: '', pullRequestUrl: '', environment: null, storyPoints: '101' })).toMatchObject({ ok: false, message: expect.stringContaining('0 bis 100') });
    expect(parseMetaFields({ branch: '', pullRequestUrl: '', environment: null, storyPoints: '2.5' })).toMatchObject({ ok: false });
    expect(parseMetaFields({ branch: 'a\nb', pullRequestUrl: '', environment: null, storyPoints: '' })).toMatchObject({ ok: false, message: expect.stringContaining('Branch') });
  });

  it('beschriftet PR-Links und Umgebungen', () => {
    expect(pullRequestLabel('https://github.com/Hasan-Abouorra/shinka/pull/21')).toBe('PR #21');
    expect(pullRequestLabel('https://gitlab.com/a/b/-/merge_requests/4')).toBe('PR #4');
    expect(pullRequestLabel('https://example.com/review/abc')).toBe('example.com');
    expect(environmentLabel('production')).toBe('Produktion');
    expect(environmentLabel(null)).toBeNull();
  });
});

describe('Fortschritt in Liste und Board', () => {
  it('zeigt bei Dev-Quests Schritte und offene Bugs', () => {
    expect(itemsLabel('dev', { quest_id: QUEST, total: 5, done: 2, bugs: 1 })).toBe('2 von 5 Schritten · 1 offener Bug');
    expect(itemsLabel('dev', { quest_id: QUEST, total: 0, done: 0, bugs: 2 })).toBe('2 offene Bugs');
    expect(itemsLabel('dev', { quest_id: QUEST, total: 3, done: 3, bugs: 0 })).toBe('3 von 3 Schritten');
    expect(itemsLabel('dev', { quest_id: QUEST, total: 0, done: 0, bugs: 0 })).toBeNull();
  });
});

/** Schreiber und Datenbank zum Mitlesen: hält fest, was die Aktionen schreiben würden. */
function fakeStore(checkedSteps: readonly string[] = [], earnedKeys: readonly string[] = []) {
  const writes: [string, string, string | null, RowValues][] = [];
  const writer: LocalWriter = {
    insert: (table, values) => {
      writes.push(['insert', table, null, values]);
      return Promise.resolve(`neu-${writes.length}`);
    },
    update: (table, id, changes) => {
      writes.push(['update', table, id, changes]);
      return Promise.resolve();
    },
    remove: (table, id) => {
      writes.push(['remove', table, id, {}]);
      return Promise.resolve();
    },
  };
  const database = {
    getAll: <T,>(sql: string, parameters: unknown[] = []) => {
      if (sql.includes("kind = 'step' AND done")) {
        return Promise.resolve(checkedSteps.map((id) => ({ id })) as T[]);
      }
      if (sql.includes('dedup_key = ?')) {
        return Promise.resolve((earnedKeys.includes(parameters[0] as string) ? [{ id: 'e1' }] : []) as T[]);
      }
      return Promise.resolve([] as T[]);
    },
  };
  return { writer, database, writes };
}

function questRow(overrides: Partial<QuestRow>): QuestRow {
  return {
    id: QUEST,
    title: 'Login-Flow',
    lens: 'dev',
    status: 'open',
    priority: 0,
    due_on: null,
    due_at: null,
    due_tz: null,
    recurrence_rule: null,
    payload: JSON.stringify({ v: 1 }),
    mission_id: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

const CONTEXT = { now: '2026-12-20T18:00:00.000Z', timeZone: 'Europe/Berlin' };

describe('Schritte abhaken', () => {
  it('bringt beim ersten Haken ein Ereignis mit 20 DEV, danach nicht mehr', async () => {
    const first = fakeStore();
    expect(await setStepDone(first, QUEST, { id: 's1' }, true, CONTEXT)).toBe(true);
    expect(first.writes.map(([op, table]) => `${op} ${table}`)).toEqual(['update quest_items', 'insert events']);
    expect(first.writes[1]![3]).toMatchObject({ type: 'dev.step_completed', dedup_key: 'dev.step_completed:s1', local_day: '2026-12-20' });

    const again = fakeStore([], ['dev.step_completed:s1']);
    expect(await setStepDone(again, QUEST, { id: 's1' }, true, CONTEXT)).toBe(false);
    expect(again.writes.map(([op, table]) => `${op} ${table}`)).toEqual(['update quest_items']);

    const other = fakeStore([], ['dev.step_completed:s1']);
    expect(await setStepDone(other, QUEST, { id: 's2' }, true, CONTEXT)).toBe(true);

    const open = fakeStore();
    expect(await setStepDone(open, QUEST, { id: 's1' }, false, CONTEXT)).toBe(false);
    expect(open.writes).toEqual([['update', 'quest_items', 's1', { done: false }]]);
  });

  it('schreibt Branch und Story Points in die Nutzlast und lässt Leeres weg', async () => {
    const store = fakeStore();
    await updateDevMeta(store.writer, questRow({ payload: JSON.stringify({ v: 1, branch: 'alt', environment: 'local' }) }), {
      branch: 'feat/login',
      pullRequestUrl: null,
      environment: null,
      storyPoints: 3,
    });
    expect(store.writes).toEqual([['update', 'quests', QUEST, { lens: 'dev', payload: { v: 1, branch: 'feat/login', storyPoints: 3 } }]]);
  });
});

describe('Haken wiederkehrender Quests', () => {
  it('setzt nach einem erledigten Termin die Schritte einer Dev-Quest zurück', async () => {
    const store = fakeStore(['s1', 's2']);
    const completion = await completeQuestRow(store, questRow({ recurrence_rule: 'FREQ=WEEKLY', due_on: '2026-12-20' }), CONTEXT);
    expect(completion.changes).toMatchObject({ due_on: '2026-12-27' });
    expect(store.writes.filter(([, table]) => table === 'quest_items')).toEqual([
      ['update', 'quest_items', 's1', { done: false }],
      ['update', 'quest_items', 's2', { done: false }],
    ]);
  });

  it('setzt sie auch bei Ritualen zurück, sonst nicht', async () => {
    const ritual = fakeStore(['s1']);
    await completeQuestRow(ritual, questRow({ lens: 'ritual', recurrence_rule: 'FREQ=DAILY', due_on: '2026-12-20', payload: null }), CONTEXT);
    expect(ritual.writes.filter(([, table]) => table === 'quest_items')).toHaveLength(1);

    const general = fakeStore(['s1']);
    await completeQuestRow(general, questRow({ lens: 'general', recurrence_rule: 'FREQ=DAILY', due_on: '2026-12-20', payload: null }), CONTEXT);
    expect(general.writes.filter(([, table]) => table === 'quest_items')).toEqual([]);

    const once = fakeStore(['s1']);
    await completeQuestRow(once, questRow({}), CONTEXT);
    expect(once.writes.filter(([, table]) => table === 'quest_items')).toEqual([]);
  });

  it('setzt sie beim Verschieben nach „Fertig“ zurück, beim Verschieben zwischen offenen Spalten nicht', async () => {
    const done = fakeStore(['s1']);
    await moveQuestRow(done, questRow({ recurrence_rule: 'FREQ=WEEKLY', due_on: '2026-12-20', status: 'review' }), 'done', CONTEXT);
    expect(done.writes.filter(([, table]) => table === 'quest_items')).toEqual([['update', 'quest_items', 's1', { done: false }]]);

    const active = fakeStore(['s1']);
    await moveQuestRow(active, questRow({ recurrence_rule: 'FREQ=WEEKLY', due_on: '2026-12-20' }), 'active', CONTEXT);
    expect(active.writes.filter(([, table]) => table === 'quest_items')).toEqual([]);
  });
});
