import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { LoggedSet } from '@shinka/lenses';
import type { LocalWriter, RowValues } from '@shinka/sync';
import { completeCampaign, reopenCampaign, setCampaignGoal, setCampaignStat } from '../src/campaigns/actions';
import { LEARNED_WORDS, orderCampaigns, type CampaignRow, type MissionCount, type MissionRow } from '../src/campaigns/data';
import {
  bestOfExercise,
  fitnessGoalFrom,
  goalFits,
  goalLabel,
  goalOf,
  goalState,
  numberInput,
  streakGoalFrom,
  wordsGoalFrom,
  type GoalFacts,
} from '../src/campaigns/goals';
import { campaignsForExercises, summarize } from '../src/campaigns/summary';

const SPANISH = '0193a5b0-7c00-7000-8000-00000000fe13';

function set(exercise: string, reps: number, weightKg: number | null, id = `s-${exercise}-${reps}-${weightKg}`): LoggedSet {
  return { id, questId: 'q1', exerciseId: null, exercise, occurrence: 'once', reps, weightKg };
}

function facts(overrides: Partial<GoalFacts> = {}): GoalFacts {
  return { sets: [], learnedWords: new Map(), streak: 0, ...overrides };
}

function campaign(overrides: Partial<CampaignRow> = {}): CampaignRow {
  return { id: 'c1', title: '100 kg Bankdrücken', stat: 'FIT', goal: null, status: 'active', created_at: '2026-12-25T10:00:00Z', ...overrides };
}

const BENCH = JSON.stringify({ v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 });

describe('Form des Ziels wie die Prüfung in V9 (ADR 0038, Punkt 7)', () => {
  it('liest gültige Ziele als Text oder Objekt', () => {
    expect(goalOf(BENCH)).toEqual({ v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 });
    expect(goalOf({ v: 1, kind: 'reps', exercise: 'Klimmzüge', start: 5, target: 20 })).not.toBeNull();
    expect(goalOf({ v: 1, kind: 'words', languageId: SPANISH, target: 760 })).not.toBeNull();
    expect(goalOf({ v: 1, kind: 'streak', weeks: 10 })).not.toBeNull();
    expect(goalOf(null)).toBeNull();
  });

  it('lehnt alles ab, was die Datenbank ablehnt', () => {
    for (const raw of [
      '{kaputt',
      [],
      '"100 kg"',
      { v: 2, kind: 'streak', weeks: 10 },
      { kind: 'streak', weeks: 10 },
      { v: 1, kind: 'distance', km: 21 },
      { v: 1, kind: 'streak', weeks: 10, extra: true },
      { v: 1, kind: 'streak' },
      { v: 1, kind: 'streak', weeks: 0 },
      { v: 1, kind: 'streak', weeks: 521 },
      { v: 1, kind: 'streak', weeks: 2.5 },
      { v: 1, kind: 'streak', weeks: '10' },
      { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60 },
      { v: 1, kind: 'weight', exercise: '', start: 60, target: 100 },
      { v: 1, kind: 'weight', exercise: 'x'.repeat(81), start: 60, target: 100 },
      { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 100, target: 100 },
      { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: -5, target: 100 },
      { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 1000.5 },
      { v: 1, kind: 'reps', exercise: 'Klimmzüge', start: 5, target: 20.5 },
      { v: 1, kind: 'words', languageId: 'spanisch', target: 760 },
      { v: 1, kind: 'words', languageId: SPANISH, target: 0 },
    ]) {
      expect(goalOf(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it('lässt ein Ziel nur im passenden Bereich gelten (Punkt 3)', () => {
    const weight = goalOf(BENCH)!;
    expect(goalFits(weight, 'FIT')).toBe(true);
    expect(goalFits(weight, 'DEV')).toBe(false);
    expect(goalFits(weight, null)).toBe(false);
    expect(goalFits(goalOf({ v: 1, kind: 'words', languageId: SPANISH, target: 5 })!, 'LNG')).toBe(true);
    expect(goalFits(goalOf({ v: 1, kind: 'streak', weeks: 5 })!, 'GRW')).toBe(true);
    expect(goalFits(goalOf({ v: 1, kind: 'streak', weeks: 5 })!, 'KNW')).toBe(false);
  });
});

describe('Stand je Art (Punkte 1 und 2)', () => {
  it('nimmt bei Fitness die Bestleistung der Übung nach ihrem Namen, schwerstes Gewicht oder meiste Wiederholungen', () => {
    const sets = [set('Bankdrücken', 8, 80), set(' bankdrücken ', 3, 82.5), set('Kniebeugen', 5, 120), set('Bankdrücken', 12, null)];
    expect(bestOfExercise(sets, 'Bankdrücken', 'weight')).toBe(82.5);
    expect(bestOfExercise(sets, 'Bankdrücken', 'reps')).toBe(12);
    expect(bestOfExercise(sets, 'Klimmzüge', 'reps')).toBeNull();
    const state = goalState(goalOf(BENCH)!, facts({ sets }));
    expect(state).toEqual({ current: 82.5, ratio: 0.5625, reached: false, line: 'Bestleistung 82,5 kg' });
  });

  it('beginnt ohne Satz bei 0 % und erreicht das Ziel ab dem Zielgewicht', () => {
    expect(goalState(goalOf(BENCH)!, facts())).toEqual({ current: null, ratio: 0, reached: false, line: 'Noch kein Satz, Start 60 kg' });
    expect(goalState(goalOf(BENCH)!, facts({ sets: [set('Bankdrücken', 1, 50)] })).ratio).toBe(0);
    const reached = goalState(goalOf(BENCH)!, facts({ sets: [set('Bankdrücken', 1, 102.5)] }));
    expect(reached.reached).toBe(true);
    expect(reached.ratio).toBe(1);
  });

  it('zählt Wiederholungen eines Satzes', () => {
    const goal = goalOf({ v: 1, kind: 'reps', exercise: 'Klimmzüge', start: 5, target: 20 })!;
    expect(goalState(goal, facts({ sets: [set('Klimmzüge', 11, null)] }))).toEqual({
      current: 11,
      ratio: 0.4,
      reached: false,
      line: 'Bestleistung 11 Wiederholungen',
    });
    expect(goalState(goal, facts()).line).toBe('Noch kein Satz, Start 5 Wiederholungen');
  });

  it('zählt gelernte Wörter der Sprache des Ziels', () => {
    const goal = goalOf({ v: 1, kind: 'words', languageId: SPANISH, target: 760 })!;
    expect(goalState(goal, facts({ learnedWords: new Map([[SPANISH, 312]]) }))).toEqual({
      current: 312,
      ratio: 312 / 760,
      reached: false,
      line: '312 von 760 Wörtern',
    });
    expect(goalState(goal, facts({ learnedWords: new Map([['andere', 900]]) })).line).toBe('0 von 760 Wörtern');
    expect(goalState(goalOf({ v: 1, kind: 'words', languageId: SPANISH, target: 1 })!, facts()).line).toBe('0 von 1 Wort');
    expect(goalState(goal, facts({ learnedWords: new Map([[SPANISH, 800]]) }))).toMatchObject({ ratio: 1, reached: true });
  });

  it('misst die Serie des Wochenrhythmus in Wochen', () => {
    const goal = goalOf({ v: 1, kind: 'streak', weeks: 10 })!;
    expect(goalState(goal, facts({ streak: 8 }))).toEqual({ current: 8, ratio: 0.8, reached: false, line: 'Serie seit 8 Wochen' });
    expect(goalState(goal, facts({ streak: 1 })).line).toBe('Serie seit 1 Woche');
    expect(goalState(goal, facts()).line).toBe('Noch keine Serie');
    expect(goalState(goal, facts({ streak: 10 })).reached).toBe(true);
  });

  it('beschreibt das Ziel im Screen der Kampagne', () => {
    expect(goalLabel(goalOf(BENCH)!, null)).toBe('100 kg Bankdrücken, Start 60 kg');
    expect(goalLabel(goalOf({ v: 1, kind: 'words', languageId: SPANISH, target: 760 })!, 'Spanisch')).toBe('760 Wörter in Spanisch');
    expect(goalLabel(goalOf({ v: 1, kind: 'words', languageId: SPANISH, target: 760 })!, null)).toBe(
      '760 Wörter in einer Sprache, die es nicht mehr gibt',
    );
    expect(goalLabel(goalOf({ v: 1, kind: 'streak', weeks: 1 })!, null)).toBe('1 Woche in Serie');
  });
});

describe('Gelernte Wörter aus der lokalen Datenbank (Punkt 1)', () => {
  it('zählt je Sprache die Einträge mit mindestens einer bewerteten Karte, jeden Eintrag einmal', () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(`CREATE TABLE vocab_entries (id TEXT PRIMARY KEY, language_id TEXT);
      CREATE TABLE cards (id TEXT PRIMARY KEY, entry_id TEXT, direction TEXT);
      CREATE TABLE review_logs (id TEXT PRIMARY KEY, card_id TEXT, rating INTEGER)`);
    const entry = sqlite.prepare('INSERT INTO vocab_entries VALUES (?, ?)');
    const card = sqlite.prepare('INSERT INTO cards VALUES (?, ?, ?)');
    const review = sqlite.prepare('INSERT INTO review_logs VALUES (?, ?, ?)');
    entry.run('e1', SPANISH);
    entry.run('e2', SPANISH);
    entry.run('e3', SPANISH);
    entry.run('e4', 'arabisch');
    card.run('c1', 'e1', 'forward');
    card.run('c1r', 'e1', 'reverse');
    card.run('c2', 'e2', 'forward');
    card.run('c3', 'e3', 'forward');
    card.run('c4', 'e4', 'forward');
    review.run('r1', 'c1', 3);
    review.run('r2', 'c1r', 1);
    review.run('r3', 'c1', 4);
    review.run('r4', 'c2', 1);
    review.run('r5', 'c4', 3);
    const rows = sqlite.prepare(`${LEARNED_WORDS} ORDER BY language_id`).all();
    expect(rows.map((row) => ({ ...row }))).toEqual([
      { language_id: SPANISH, learned: 2 },
      { language_id: 'arabisch', learned: 1 },
    ]);
  });
});

describe('Eingaben im Screen (Punkt 3)', () => {
  it('liest Zahlen mit Komma oder Punkt', () => {
    expect(numberInput('82,5')).toBe(82.5);
    expect(numberInput(' 100 ')).toBe(100);
    expect(numberInput('1.5')).toBe(1.5);
    expect(numberInput('-5')).toBeNull();
    expect(numberInput('zehn')).toBeNull();
    expect(numberInput('')).toBeNull();
  });

  it('baut Ziele aus den Feldern und nennt, was nicht passt', () => {
    expect(fitnessGoalFrom('weight', { exercise: '  Bank  drücken ', start: '60', target: '100' })).toEqual({
      v: 1,
      kind: 'weight',
      exercise: 'Bank drücken',
      start: 60,
      target: 100,
    });
    expect(fitnessGoalFrom('weight', { exercise: '', start: '60', target: '100' })).toMatch(/Namen/);
    expect(fitnessGoalFrom('weight', { exercise: 'Bankdrücken', start: '', target: '100' })).toBe('Start und Ziel brauchen eine Zahl.');
    expect(fitnessGoalFrom('weight', { exercise: 'Bankdrücken', start: '100', target: '60' })).toBe('Das Ziel liegt über dem Start.');
    expect(fitnessGoalFrom('reps', { exercise: 'Klimmzüge', start: '12', target: '12' })).toBe('Das Ziel liegt über dem Start.');
    expect(fitnessGoalFrom('weight', { exercise: 'Bankdrücken', start: '60', target: '1200' })).toBe('Das Ziel liegt höchstens bei 1000 kg.');
    expect(fitnessGoalFrom('reps', { exercise: 'Klimmzüge', start: '5', target: '20,5' })).toBe('Wiederholungen sind ganze Zahlen.');
    expect(wordsGoalFrom(null, '760')).toBe('Wähl eine Sprache.');
    expect(wordsGoalFrom(SPANISH, '760')).toEqual({ v: 1, kind: 'words', languageId: SPANISH, target: 760 });
    expect(wordsGoalFrom(SPANISH, '0')).toMatch(/zwischen 1 und 100\.000/);
    expect(streakGoalFrom('10')).toEqual({ v: 1, kind: 'streak', weeks: 10 });
    expect(streakGoalFrom('600')).toMatch(/zwischen 1 und 520/);
  });
});

describe('Karte und Screen (Punkte 2, 4 und 5)', () => {
  const missions: MissionRow[] = [{ id: 'm1', campaign_id: 'c1', title: 'Grundkraft', status: 'active', due_on: null, created_at: null }];
  const counts = new Map<string, MissionCount>([['m1', { mission_id: 'm1', quests: 4, countable: 4, done: 1 }]]);

  it('misst mit Ziel das Ziel und ohne Ziel die Quests', () => {
    const measured = summarize(campaign({ goal: BENCH }), missions, counts, facts({ sets: [set('Bankdrücken', 3, 82.5)] }));
    expect(measured).toMatchObject({ ratio: 0.5625, cardLine: 'Bestleistung 82,5 kg', progressLine: 'Bestleistung 82,5 kg', reached: false, done: false });
    expect(measured.goal).not.toBeNull();
    const counted = summarize(campaign(), missions, counts, facts());
    expect(counted).toMatchObject({ ratio: 0.25, cardLine: '1 Mission, 4 Quests', progressLine: '1 von 4 Quests erledigt', goal: null });
  });

  it('lässt ein Ziel im falschen Bereich nicht gelten und zählt dann die Quests', () => {
    const wrong = summarize(campaign({ stat: 'DEV', goal: BENCH }), missions, counts, facts({ sets: [set('Bankdrücken', 3, 100)] }));
    expect(wrong).toMatchObject({ goal: null, ratio: 0.25, reached: false, lens: 'dev' });
  });

  it('zeigt Erreicht und Abgeschlossen', () => {
    const reached = summarize(campaign({ goal: BENCH }), missions, counts, facts({ sets: [set('Bankdrücken', 1, 100)] }));
    expect(reached).toMatchObject({ reached: true, cardLine: 'Ziel erreicht · Bestleistung 100 kg' });
    const done = summarize(campaign({ goal: BENCH, status: 'done' }), missions, counts, facts({ sets: [set('Bankdrücken', 1, 100)] }));
    expect(done).toMatchObject({ done: true, cardLine: 'Abgeschlossen · Ziel erreicht · Bestleistung 100 kg' });
    expect(summarize(campaign({ status: 'done' }), [], new Map(), facts()).cardLine).toBe('Abgeschlossen · Noch keine Mission');
  });

  it('stellt abgeschlossene Kampagnen hinter die aktiven', () => {
    const ordered = orderCampaigns([
      campaign({ id: 'alt-fertig', status: 'done', created_at: '2026-12-01T00:00:00Z' }),
      campaign({ id: 'neu', created_at: '2026-12-20T00:00:00Z' }),
      campaign({ id: 'alt', created_at: '2026-12-02T00:00:00Z' }),
      campaign({ id: 'ohne-status', status: undefined, created_at: '2026-12-03T00:00:00Z' }),
    ]);
    expect(ordered.map((row) => row.id)).toEqual(['alt', 'ohne-status', 'neu', 'alt-fertig']);
  });

  it('findet für die Fitness-Lens die aktiven Kampagnen mit einem Ziel zu ihren Übungen (Punkt 6)', () => {
    const campaigns = [
      campaign({ id: 'bank', goal: BENCH }),
      campaign({ id: 'fertig', goal: BENCH, status: 'done' }),
      campaign({ id: 'falscher-bereich', stat: 'DEV', goal: BENCH }),
      campaign({ id: 'klimmzug', goal: JSON.stringify({ v: 1, kind: 'reps', exercise: 'Klimmzüge', start: 5, target: 20 }) }),
      campaign({ id: 'ohne-ziel' }),
    ];
    expect(campaignsForExercises(campaigns, [' BANKdrücken']).map(({ campaign: row }) => row.id)).toEqual(['bank']);
    expect(campaignsForExercises(campaigns, ['Kniebeugen'])).toEqual([]);
  });
});

describe('Schreiben (Punkte 3, 5 und 7)', () => {
  function recordingWriter() {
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
    return { writer, writes };
  }

  it('schreibt Ziel, Abschluss und Bereich; ein Wechsel des Bereichs entfernt ein Ziel', async () => {
    const { writer, writes } = recordingWriter();
    const goal = goalOf(BENCH)!;
    await setCampaignGoal(writer, 'c1', goal);
    await setCampaignGoal(writer, 'c1', null);
    await completeCampaign(writer, 'c1');
    await reopenCampaign(writer, 'c1');
    await setCampaignStat(writer, 'c1', 'DEV', true);
    await setCampaignStat(writer, 'c1', 'KNW');
    expect(writes).toEqual([
      ['update', 'campaigns', 'c1', { goal }],
      ['update', 'campaigns', 'c1', { goal: null }],
      ['update', 'campaigns', 'c1', { status: 'done' }],
      ['update', 'campaigns', 'c1', { status: 'active' }],
      ['update', 'campaigns', 'c1', { stat: 'DEV', goal: null }],
      ['update', 'campaigns', 'c1', { stat: 'KNW' }],
    ]);
  });
});
