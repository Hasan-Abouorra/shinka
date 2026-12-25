import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { LocalWriter, RowValues } from '@shinka/sync';
import {
  assignQuest,
  completeMission,
  createCampaign,
  createMission,
  deleteCampaign,
  deleteMission,
  moveMission,
  renameCampaign,
  reopenMission,
  setMissionEnd,
} from '../src/campaigns/actions';
import {
  campaignProgress,
  cardLine,
  lensOfCampaign,
  MISSION_COUNTS,
  missionLine,
  missionOptions,
  missionPath,
  missionProgress,
  missionsOf,
  orderCampaigns,
  orderMissions,
  orphanMissions,
  progressLine,
  QUESTS_OF_MISSION,
  ratioOf,
  statOf,
  titleOf,
  type CampaignRow,
  type MissionCount,
  type MissionRow,
} from '../src/campaigns/data';
import { createQuest } from '../src/quests/actions';

// Freitag, 25. Dezember 2026.
const TODAY = '2026-12-25';

function campaign(id: string, created_at: string | null, stat: string | null = 'FIT', title = `Kampagne ${id}`): CampaignRow {
  return { id, title, stat, created_at };
}

function mission(id: string, overrides: Partial<MissionRow> = {}): MissionRow {
  return { id, campaign_id: 'c1', title: `Mission ${id}`, status: 'active', due_on: null, created_at: '2026-12-10T10:00:00Z', ...overrides };
}

function counts(...rows: MissionCount[]): ReadonlyMap<string, MissionCount> {
  return new Map(rows.map((row) => [row.mission_id, row]));
}

/** Schreiber zum Mitlesen: hält fest, was die Aktionen schreiben würden. */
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

describe('Reihenfolge (ADR 0037, Punkte 2 und 5)', () => {
  it('ordnet Kampagnen nach dem Anlegen, bei gleicher Zeit nach ID', () => {
    const ordered = orderCampaigns([campaign('b', '2026-12-20T10:00:00Z'), campaign('c', null), campaign('a', '2026-12-20T10:00:00Z')]);
    expect(ordered.map((row) => row.id)).toEqual(['c', 'a', 'b']);
  });

  it('zeigt aktive Missionen mit Ende zuerst, dann ohne Ende nach dem Anlegen, dann abgeschlossene', () => {
    const ordered = orderMissions([
      mission('done', { status: 'done', due_on: '2026-12-01' }),
      mission('late', { created_at: '2026-12-20T00:00:00Z' }),
      mission('march', { due_on: '2027-03-01' }),
      mission('early', { created_at: '2026-12-01T00:00:00Z' }),
      mission('jan', { due_on: '2027-01-15' }),
    ]);
    expect(ordered.map((row) => row.id)).toEqual(['jan', 'march', 'early', 'late', 'done']);
  });

  it('nimmt nur die Missionen der Kampagne und keine archivierten', () => {
    const rows = [mission('a'), mission('b', { campaign_id: 'c2' }), mission('c', { status: 'archived' })];
    expect(missionsOf('c1', rows).map((row) => row.id)).toEqual(['a']);
  });

  it('erkennt Missionen ohne Kampagne, auch wenn ihre Kampagne auf dem Gerät fehlt (Punkt 12)', () => {
    const rows = [mission('a'), mission('b', { campaign_id: null }), mission('c', { campaign_id: 'weg' }), mission('d', { campaign_id: null, status: 'archived' })];
    expect(orphanMissions(rows, [campaign('c1', null)]).map((row) => row.id)).toEqual(['b', 'c']);
  });
});

describe('Fortschritt (Punkt 3)', () => {
  it('zählt erledigte von allen einmaligen Quests einer Mission', () => {
    expect(missionProgress(mission('a'), counts({ mission_id: 'a', quests: 5, countable: 4, done: 1 }))).toEqual({ missions: 1, quests: 5, countable: 4, done: 1 });
  });

  it('zählt bei einer abgeschlossenen Mission alle einmaligen Quests als erledigt', () => {
    expect(missionProgress(mission('a', { status: 'done' }), counts({ mission_id: 'a', quests: 5, countable: 4, done: 1 })).done).toBe(4);
  });

  it('kommt ohne Quests auf null und nimmt Zahlen auch als Text', () => {
    expect(missionProgress(mission('a'), counts())).toEqual({ missions: 1, quests: 0, countable: 0, done: 0 });
    const textual = { mission_id: 'a', quests: '3', countable: '2', done: '2' } as unknown as MissionCount;
    expect(missionProgress(mission('a'), counts(textual))).toEqual({ missions: 1, quests: 3, countable: 2, done: 2 });
  });

  it('summiert über die Missionen einer Kampagne', () => {
    const rows = [mission('a'), mission('b', { status: 'done' })];
    const progress = campaignProgress(rows, counts({ mission_id: 'a', quests: 8, countable: 8, done: 3 }, { mission_id: 'b', quests: 3, countable: 2, done: 0 }));
    expect(progress).toEqual({ missions: 2, quests: 11, countable: 10, done: 5 });
    expect(ratioOf(progress)).toBe(0.5);
    expect(ratioOf({ missions: 1, quests: 2, countable: 0, done: 0 })).toBe(0);
  });

  it('beschreibt Karte, Fortschritt und Mission in Worten', () => {
    expect(cardLine({ missions: 0, quests: 0, countable: 0, done: 0 })).toBe('Noch keine Mission');
    expect(cardLine({ missions: 1, quests: 1, countable: 1, done: 0 })).toBe('1 Mission, 1 Quest');
    expect(cardLine({ missions: 2, quests: 11, countable: 10, done: 3 })).toBe('2 Missionen, 11 Quests');
    expect(progressLine({ missions: 1, quests: 0, countable: 0, done: 0 })).toBe('Noch keine Quests');
    expect(progressLine({ missions: 1, quests: 2, countable: 0, done: 0 })).toBe('Nur wiederkehrende Quests; sie zählen nicht zum Fortschritt');
    expect(progressLine({ missions: 1, quests: 1, countable: 1, done: 0 })).toBe('0 von 1 Quest erledigt');
    expect(progressLine({ missions: 2, quests: 12, countable: 11, done: 3 })).toBe('3 von 11 Quests erledigt');
    const open = { missions: 1, quests: 5, countable: 5, done: 3 };
    expect(missionLine(mission('a', { due_on: '2027-01-31' }), open, TODAY)).toBe('bis 31.1.2027 · 3 von 5 Quests erledigt');
    expect(missionLine(mission('a', { due_on: '2026-12-26' }), open, TODAY)).toBe('bis morgen · 3 von 5 Quests erledigt');
    expect(missionLine(mission('a'), open, TODAY)).toBe('3 von 5 Quests erledigt');
    expect(missionLine(mission('a', { status: 'done' }), open, TODAY)).toBe('Abgeschlossen · 5 Quests');
    expect(missionLine(mission('a', { status: 'done' }), { missions: 1, quests: 0, countable: 0, done: 0 }, TODAY)).toBe('Abgeschlossen');
  });

  it('zählt in SQL die sichtbaren, die einmaligen und die erledigten Quests je Mission', () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec('CREATE TABLE quests (id TEXT PRIMARY KEY, mission_id TEXT, status TEXT, recurrence_rule TEXT)');
    const insert = sqlite.prepare('INSERT INTO quests VALUES (?, ?, ?, ?)');
    insert.run('q1', 'm1', 'open', null);
    insert.run('q2', 'm1', 'done', null);
    insert.run('q3', 'm1', 'archived', null);
    insert.run('q4', 'm1', 'open', 'FREQ=DAILY');
    insert.run('q5', 'm2', 'done', null);
    insert.run('q6', null, 'done', null);
    const rows = sqlite.prepare(`${MISSION_COUNTS} ORDER BY mission_id`).all();
    expect(rows.map((row) => ({ ...row }))).toEqual([
      { mission_id: 'm1', quests: 3, countable: 2, done: 1 },
      { mission_id: 'm2', quests: 1, countable: 1, done: 1 },
    ]);
  });

  it('listet die Quests einer Mission: offene nach Termin, erledigte am Ende, keine archivierten', () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(
      'CREATE TABLE quests (id TEXT PRIMARY KEY, title TEXT, lens TEXT, status TEXT, priority INTEGER, due_on TEXT, due_at TEXT, due_tz TEXT, recurrence_rule TEXT, payload TEXT, mission_id TEXT, created_at TEXT, updated_at TEXT)',
    );
    const insert = sqlite.prepare("INSERT INTO quests (id, status, due_on, due_at, mission_id, created_at) VALUES (?, ?, ?, ?, 'm1', ?)");
    insert.run('ohne', 'open', null, null, '2026-12-01');
    insert.run('fertig', 'done', '2026-12-20', null, '2026-12-01');
    insert.run('termin', 'active', null, '2026-12-27T17:00:00Z', '2026-12-02');
    insert.run('morgen', 'open', '2026-12-26', null, '2026-12-03');
    insert.run('weg', 'archived', '2026-12-20', null, '2026-12-01');
    const ids = sqlite.prepare(QUESTS_OF_MISSION).all('m1').map((row) => row.id);
    expect(ids).toEqual(['morgen', 'termin', 'ohne', 'fertig']);
  });
});

describe('Wahl der Mission (Punkte 7 und 8)', () => {
  const campaigns = [campaign('c2', '2026-12-02T00:00:00Z', 'DEV', 'Eigene App'), campaign('c1', '2026-12-01T00:00:00Z', 'FIT', '100 kg')];
  const missions = [
    mission('m1'),
    mission('m2', { campaign_id: 'c2' }),
    mission('m3', { status: 'done' }),
    mission('m4', { campaign_id: null }),
    mission('m5', { status: 'archived' }),
  ];

  it('bietet die aktiven Missionen in der Reihenfolge ihrer Kampagnen, dann die ohne Kampagne', () => {
    expect(missionOptions(missions, campaigns)).toEqual([
      { id: 'm1', title: 'Mission m1', campaign: '100 kg', lens: 'fitness' },
      { id: 'm2', title: 'Mission m2', campaign: 'Eigene App', lens: 'dev' },
      { id: 'm4', title: 'Mission m4', campaign: null, lens: 'general' },
    ]);
  });

  it('lässt die aktuelle Mission wählbar, auch wenn sie abgeschlossen ist, aber keine archivierte', () => {
    expect(missionOptions(missions, campaigns, 'm3').map((option) => option.id)).toEqual(['m1', 'm3', 'm2', 'm4']);
    expect(missionOptions(missions, campaigns, 'm5').map((option) => option.id)).toEqual(['m1', 'm2', 'm4']);
  });

  it('findet Kampagne und Mission einer Quest für die Kopfzeile', () => {
    expect(missionPath('m2', missions, campaigns)).toEqual({ mission: missions[1], campaign: campaigns[0] });
    expect(missionPath('m4', missions, campaigns)).toEqual({ mission: missions[3], campaign: null });
    expect(missionPath('m5', missions, campaigns)).toBeNull();
    expect(missionPath('gibt-es-nicht', missions, campaigns)).toBeNull();
    expect(missionPath(null, missions, campaigns)).toBeNull();
  });
});

describe('Bereich und Titel (Punkt 4)', () => {
  it('ordnet jedem Bereich die Lens für Siegel und Farbe zu', () => {
    expect(lensOfCampaign({ stat: 'DEV' })).toBe('dev');
    expect(lensOfCampaign({ stat: 'GRW' })).toBe('ritual');
    expect(lensOfCampaign({ stat: null })).toBe('general');
    expect(lensOfCampaign({ stat: 'XYZ' })).toBe('general');
    expect(statOf('LNG')).toBe('LNG');
    expect(statOf('lng')).toBeNull();
  });

  it('nimmt Titel mit 1 bis 200 Zeichen ohne Ränder, gezählt wie die Datenbank', () => {
    expect(titleOf('  100 kg Bankdrücken ')).toBe('100 kg Bankdrücken');
    expect(titleOf('   ')).toBeNull();
    expect(titleOf('x'.repeat(201))).toBeNull();
    expect(titleOf('語'.repeat(200))).toBe('語'.repeat(200));
    expect(titleOf('😀'.repeat(200))).toBe('😀'.repeat(200));
  });
});

describe('Schreiben (Punkte 5, 6 und 10)', () => {
  it('legt eine Kampagne mit Titel und Bereich an und lehnt einen leeren Titel ab', async () => {
    const { writer, writes } = recordingWriter();
    await createCampaign(writer, ' 100 kg Bankdrücken ', 'FIT');
    await renameCampaign(writer, 'c1', 'Neu');
    await expect(createCampaign(writer, '  ', 'FIT')).rejects.toThrow('1 bis 200 Zeichen');
    expect(writes).toEqual([
      ['insert', 'campaigns', null, { title: '100 kg Bankdrücken', stat: 'FIT' }],
      ['update', 'campaigns', 'c1', { title: 'Neu' }],
    ]);
  });

  it('löscht eine Kampagne mit ihren Missionen, aber keine Quest und keine fremde Mission', async () => {
    const { writer, writes } = recordingWriter();
    await deleteCampaign(writer, 'c1', [mission('m1'), mission('m2', { campaign_id: 'c2' }), mission('m3', { status: 'done' })]);
    expect(writes).toEqual([
      ['remove', 'missions', 'm1', {}],
      ['remove', 'missions', 'm3', {}],
      ['remove', 'campaigns', 'c1', {}],
    ]);
  });

  it('schreibt Missionen und Zuordnungen je Feld', async () => {
    const { writer, writes } = recordingWriter();
    await createMission(writer, 'c1', 'Grundkraft');
    await setMissionEnd(writer, 'm1', '2027-03-31');
    await setMissionEnd(writer, 'm1', null);
    await completeMission(writer, 'm1');
    await reopenMission(writer, 'm1');
    await moveMission(writer, 'm1', 'c2');
    await assignQuest(writer, 'q1', 'm1');
    await assignQuest(writer, 'q1', null);
    await deleteMission(writer, 'm1');
    expect(writes).toEqual([
      ['insert', 'missions', null, { campaign_id: 'c1', title: 'Grundkraft', status: 'active' }],
      ['update', 'missions', 'm1', { due_on: '2027-03-31' }],
      ['update', 'missions', 'm1', { due_on: null }],
      ['update', 'missions', 'm1', { status: 'done' }],
      ['update', 'missions', 'm1', { status: 'active' }],
      ['update', 'missions', 'm1', { campaign_id: 'c2' }],
      ['update', 'quests', 'q1', { mission_id: 'm1' }],
      ['update', 'quests', 'q1', { mission_id: null }],
      ['remove', 'missions', 'm1', {}],
    ]);
  });

  it('legt eine Quest aus der Schnellerfassung in der gewählten Mission an, ohne Mission ohne die Spalte', async () => {
    const { writer, writes } = recordingWriter();
    const draft = {
      valid: true,
      title: 'Bankdrücken',
      lens: 'general',
      priority: 0,
      due: null,
      recurrence: null,
      payload: { v: 1 },
      items: [],
    } as unknown as Parameters<typeof createQuest>[1];
    await createQuest(writer, draft, 'Europe/Berlin', 'm1');
    await createQuest(writer, draft, 'Europe/Berlin');
    expect(writes[0]![3]).toMatchObject({ title: 'Bankdrücken', mission_id: 'm1' });
    expect('mission_id' in writes[1]![3]).toBe(false);
  });
});
