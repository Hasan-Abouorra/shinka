import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  FIRST_REVIEWS,
  arcCampaign,
  arcOf,
  createdDayOf,
  firstReviewsByLanguage,
  mondayOf,
  noArcLine,
  weekNumber,
  weeklyArc,
  type ArcFacts,
} from '../src/campaigns/arcs';
import type { CampaignRow, MissionRow } from '../src/campaigns/data';

const SPANISH = '0193a5b0-7c00-7000-8000-00000000fe13';
/** Freitag; die Woche geht von Montag, 21., bis Sonntag, 27. Dezember 2026. */
const TODAY = '2026-12-25';
const MONDAY = '2026-12-21';

/** UUIDv7 mit dem Zeitstempel `instant`, wie sie ein Gerät beim Anlegen erzeugt. */
function uuidAt(instant: string): string {
  const hex = Date.parse(instant).toString(16).padStart(12, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7000-8000-000000000001`;
}

function campaign(id: string, created: string | null, extra: Partial<CampaignRow> = {}): CampaignRow {
  return { id, title: `Kampagne ${id}`, stat: 'DEV', goal: null, status: 'active', created_at: created, ...extra };
}

const NO_FACTS: ArcFacts = {
  setDays: [],
  firstReviews: new Map(),
  languages: new Map(),
  rhythm: { counted: 0, target: 4 },
  completions: [],
  missionOfQuest: new Map(),
  missions: [],
};

describe('Woche (ADR 0039, Punkt 1)', () => {
  it('beginnt am Montag und endet am Sonntag', () => {
    expect(mondayOf('2026-12-25')).toBe(MONDAY);
    expect(mondayOf('2026-12-21')).toBe(MONDAY);
    expect(mondayOf('2026-12-27')).toBe(MONDAY);
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
  });

  it('zählt die Wochen fortlaufend, auch über den Jahreswechsel', () => {
    expect(weekNumber('1970-01-05')).toBe(0);
    expect(weekNumber('1970-01-12')).toBe(1);
    expect(weekNumber('2027-01-04') - weekNumber('2026-12-28')).toBe(1);
    expect(weekNumber('2026-12-28') - weekNumber(MONDAY)).toBe(1);
  });
});

describe('Kampagne des Arcs (Punkt 2)', () => {
  const zone = 'Europe/Berlin';
  const a = campaign('a', '2026-11-02T09:00:00.000Z');
  const b = campaign('b', '2026-11-09 09:00:00.123456+00');
  const c = campaign('c', '2026-12-14T09:00:00.000Z');

  it('nimmt reihum je Woche eine der Kampagnen von vor dieser Woche, in der Reihenfolge des Anlegens', () => {
    const order = [a, b, c];
    const picked = [0, 1, 2, 3].map((week) => {
      const monday = new Date(Date.parse(`${MONDAY}T00:00:00Z`) + week * 7 * 86_400_000).toISOString().slice(0, 10);
      const result = arcCampaign([c, a, b], monday, zone);
      return result.campaign?.id;
    });
    const first = weekNumber(MONDAY) % 3;
    expect(picked).toEqual([0, 1, 2, 3].map((week) => order[(first + week) % 3]!.id));
  });

  it('ordnet nach dem Zeitpunkt, auch wenn Gerät und Server ihn verschieden schreiben', () => {
    // Als Text stünde „y“ vorn (Leerzeichen vor „T“), nach der Zeit ist „z“ früher.
    const local = campaign('z', '2026-11-09T09:00:00.050Z');
    const server = campaign('y', '2026-11-09 09:00:00.100000+00');
    const picks = new Set<string | undefined>();
    for (let week = 0; week < 2; week += 1) {
      const monday = new Date(Date.parse(`${MONDAY}T00:00:00Z`) + week * 7 * 86_400_000).toISOString().slice(0, 10);
      picks.add(arcCampaign([local, server], monday, zone).campaign?.id);
    }
    expect(picks).toEqual(new Set(['y', 'z']));
    const even = weekNumber(MONDAY) % 2 === 0;
    expect(arcCampaign([server, local], MONDAY, zone).campaign?.id).toBe(even ? 'z' : 'y');
  });

  it('nimmt die nächste aktive, wenn die an der Reihe abgeschlossen ist', () => {
    const index = weekNumber(MONDAY) % 3;
    const order = [a, b, c];
    const done = { ...order[index]!, status: 'done' };
    const withDone = order.map((entry) => (entry.id === done.id ? done : entry));
    expect(arcCampaign(withDone, MONDAY, zone).campaign?.id).toBe(order[(index + 1) % 3]!.id);
  });

  it('lässt Kampagnen dieser Woche und ohne Zeitstempel aus und nennt den Grund ohne Arc', () => {
    expect(arcCampaign([], MONDAY, zone)).toEqual({ campaign: null, reason: 'no-campaign' });
    expect(arcCampaign([campaign('n', '2026-12-21T08:00:00.000Z'), campaign('m', null)], MONDAY, zone)).toEqual({
      campaign: null,
      reason: 'only-new',
    });
    expect(arcCampaign([{ ...a, status: 'done' }, campaign('n', '2026-12-22T08:00:00.000Z')], MONDAY, zone)).toEqual({
      campaign: null,
      reason: 'all-done',
    });
  });

  it('liest den Zeitpunkt des Anlegens aus der UUIDv7, nicht aus `created_at` des Servers', () => {
    // Am 18. Dezember auf dem Gerät angelegt, ohne Netz, erst am 22. hochgeladen.
    const offline = campaign(uuidAt('2026-12-18T10:00:00.000Z'), '2026-12-22 08:00:00.000000+00');
    expect(createdDayOf(offline, zone)).toBe('2026-12-18');
    expect(arcCampaign([offline], MONDAY, zone).campaign?.id).toBe(offline.id);
    const fresh = campaign(uuidAt('2026-12-22T10:00:00.000Z'), '2026-12-01 08:00:00+00');
    expect(arcCampaign([fresh], MONDAY, zone)).toEqual({ campaign: null, reason: 'only-new' });
  });

  it('rechnet den Tag des Anlegens in der Zone des Nutzers', () => {
    const lateSunday = campaign('s', '2026-12-20T23:30:00.000Z');
    expect(createdDayOf(lateSunday, 'UTC')).toBe('2026-12-20');
    expect(createdDayOf(lateSunday, zone)).toBe('2026-12-21');
    expect(arcCampaign([lateSunday], MONDAY, 'UTC').campaign?.id).toBe('s');
    expect(arcCampaign([lateSunday], MONDAY, zone)).toEqual({ campaign: null, reason: 'only-new' });
  });
});

describe('Aufgabe und Stand je Ziel (Punkte 3 und 4)', () => {
  const bench = campaign('fit', '2026-11-02T09:00:00.000Z', {
    title: '100 kg Bankdrücken',
    stat: 'FIT',
    goal: JSON.stringify({ v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 }),
  });

  it('Fitness: Tage dieser Woche mit einem Satz der Übung, nach ihrem Namen', () => {
    const facts: ArcFacts = {
      ...NO_FACTS,
      setDays: [
        { exercise: 'Bankdrücken', day: '2026-12-22' },
        { exercise: 'bankdrücken ', day: '2026-12-22' },
        { exercise: 'Kniebeugen', day: '2026-12-23' },
        { exercise: 'Bankdrücken', day: '2026-12-18' },
      ],
    };
    const arc = arcOf(bench, facts, TODAY);
    expect(arc).toMatchObject({
      kind: 'training',
      task: 'An 2 Tagen Bankdrücken trainieren',
      current: 1,
      target: 2,
      ratio: 0.5,
      achieved: false,
      progressLine: '1 von 2 Tagen',
      timeLine: 'Noch 3 Tage',
    });
    const done = arcOf(bench, { ...facts, setDays: [...facts.setDays, { exercise: 'Bankdrücken', day: TODAY }] }, TODAY);
    expect(done).toMatchObject({ current: 2, achieved: true, ratio: 1, timeLine: 'Geschafft' });
  });

  it('Sprache: Einträge mit erster Bewertung in dieser Woche, so viele wie neue Karten an fünf Tagen', () => {
    const words = campaign('lng', '2026-11-02T09:00:00.000Z', {
      title: 'Spanisch B1',
      stat: 'LNG',
      goal: JSON.stringify({ v: 1, kind: 'words', languageId: SPANISH, target: 760 }),
    });
    const facts: ArcFacts = {
      ...NO_FACTS,
      languages: new Map([[SPANISH, { name: 'Spanisch', newCardsPerDay: 4 }]]),
      firstReviews: new Map([[SPANISH, ['2026-12-21', '2026-12-24', '2026-12-20']]]),
    };
    expect(arcOf(words, facts, TODAY)).toMatchObject({
      kind: 'words',
      task: '20 neue Wörter in Spanisch lernen',
      progressLine: '2 von 20 Wörtern',
    });
    const one = arcOf(words, { ...facts, languages: new Map([[SPANISH, { name: 'Spanisch', newCardsPerDay: 0 }]]) }, TODAY);
    expect(one).toMatchObject({ task: '1 neues Wort in Spanisch lernen', target: 1, current: 2, achieved: true });
    expect(arcOf(words, { ...facts, firstReviews: new Map() }, TODAY).progressLine).toBe('0 von 20 Wörtern');
  });

  it('Rituale: das Wochenziel wie auf Home', () => {
    const rhythm = campaign('grw', '2026-11-02T09:00:00.000Z', {
      stat: 'GRW',
      goal: JSON.stringify({ v: 1, kind: 'streak', weeks: 8 }),
    });
    expect(arcOf(rhythm, { ...NO_FACTS, rhythm: { counted: 2, target: 3 } }, TODAY)).toMatchObject({
      kind: 'rhythm',
      task: 'Das Wochenziel von 3 Tagen erreichen',
      progressLine: '2 von 3 Tagen',
      achieved: false,
    });
    expect(arcOf(rhythm, { ...NO_FACTS, rhythm: { counted: 1, target: 1 } }, TODAY)).toMatchObject({
      task: 'Das Wochenziel von 1 Tag erreichen',
      progressLine: '1 von 1 Tag',
      achieved: true,
    });
  });

  it('ohne messbares Ziel: Quests ihrer Missionen, die diese Woche abgehakt wurden, wiederkehrende je Termin', () => {
    const site = campaign('dev', '2026-11-02T09:00:00.000Z', { title: 'Website' });
    const missions: MissionRow[] = [
      { id: 'm1', campaign_id: 'dev', title: 'Start', status: 'done', due_on: null, created_at: null },
      { id: 'm2', campaign_id: 'other', title: 'Fremd', status: 'active', due_on: null, created_at: null },
    ];
    const facts: ArcFacts = {
      ...NO_FACTS,
      missions,
      missionOfQuest: new Map([
        ['q1', 'm1'],
        ['q2', 'm1'],
        ['q3', 'm2'],
      ]),
      completions: [
        { questId: 'q1', day: '2026-12-21' },
        { questId: 'q2', day: '2026-12-24' },
        { questId: 'q2', day: '2026-12-25' },
        { questId: 'q3', day: '2026-12-24' },
        { questId: 'q1', day: '2026-12-19' },
        { questId: 'q9', day: '2026-12-24' },
      ],
    };
    expect(arcOf(site, facts, TODAY)).toMatchObject({
      kind: 'quests',
      task: '3 Quests aus „Website“ erledigen',
      current: 3,
      progressLine: '3 von 3 Quests',
      achieved: true,
      timeLine: 'Geschafft',
    });
  });

  it('ein Ziel, das nicht zum Bereich passt, oder eine fehlende Sprache zählen wie kein Ziel', () => {
    const wrong = campaign('x', '2026-11-02T09:00:00.000Z', {
      stat: 'DEV',
      goal: JSON.stringify({ v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 }),
    });
    expect(arcOf(wrong, NO_FACTS, TODAY).kind).toBe('quests');
    const gone = campaign('y', '2026-11-02T09:00:00.000Z', {
      stat: 'LNG',
      goal: JSON.stringify({ v: 1, kind: 'words', languageId: SPANISH, target: 50 }),
    });
    expect(arcOf(gone, NO_FACTS, TODAY)).toMatchObject({ kind: 'quests', progressLine: '0 von 3 Quests' });
  });

  it('nennt am Sonntag den letzten Tag und zählt am Montag neu', () => {
    const facts: ArcFacts = { ...NO_FACTS, setDays: [{ exercise: 'Bankdrücken', day: '2026-12-26' }] };
    expect(arcOf(bench, facts, '2026-12-27')).toMatchObject({ current: 1, timeLine: 'Heute ist der letzte Tag' });
    expect(arcOf(bench, facts, '2026-12-28')).toMatchObject({ current: 0, timeLine: 'Noch 7 Tage' });
    expect(arcOf(bench, facts, MONDAY).timeLine).toBe('Noch 7 Tage');
  });
});

describe('Arc der Woche und Texte ohne Arc (Punkt 4)', () => {
  it('verbindet Wahl und Aufgabe', () => {
    const only = campaign('dev', '2026-11-02T09:00:00.000Z', { title: 'Website' });
    const result = weeklyArc([only], NO_FACTS, TODAY, 'Europe/Berlin');
    expect(result.arc?.campaign.id).toBe('dev');
    expect(weeklyArc([], NO_FACTS, TODAY, 'Europe/Berlin')).toEqual({ arc: null, reason: 'no-campaign' });
  });

  it('sagt, wann der erste Arc kommt', () => {
    expect(noArcLine('no-campaign')).toMatch(/^Noch keine Kampagne\./);
    expect(noArcLine('only-new')).toMatch(/^Dein erster Arc kommt am Montag/);
    expect(noArcLine('all-done')).toMatch(/^Alle Kampagnen sind abgeschlossen\./);
  });
});

describe('Erste Bewertungen aus der lokalen Datenbank (Punkt 3)', () => {
  it('liefert je Eintrag den Tag seiner ersten Bewertung über alle Karten, ohne unbewertete', () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(`CREATE TABLE vocab_entries (id TEXT PRIMARY KEY, language_id TEXT);
      CREATE TABLE cards (id TEXT PRIMARY KEY, entry_id TEXT);
      CREATE TABLE review_logs (id TEXT PRIMARY KEY, card_id TEXT, local_day TEXT)`);
    sqlite.exec(`INSERT INTO vocab_entries VALUES ('e1', '${SPANISH}'), ('e2', '${SPANISH}'), ('e3', '${SPANISH}'), ('e4', 'ar');
      INSERT INTO cards VALUES ('c1', 'e1'), ('c1r', 'e1'), ('c2', 'e2'), ('c3', 'e3'), ('c4', 'e4');
      INSERT INTO review_logs VALUES ('r1', 'c1', '2026-12-23'), ('r2', 'c1r', '2026-12-19'), ('r3', 'c1', '2026-12-25'),
        ('r4', 'c2', '2026-12-24'), ('r5', 'c4', '2026-12-22')`);
    const rows = sqlite.prepare(`${FIRST_REVIEWS} ORDER BY first_day`).all() as { language_id: string; first_day: string }[];
    const grouped = firstReviewsByLanguage(rows.map((row) => ({ ...row })));
    expect(grouped.get(SPANISH)).toEqual(['2026-12-19', '2026-12-24']);
    expect(grouped.get('ar')).toEqual(['2026-12-22']);
  });
});
