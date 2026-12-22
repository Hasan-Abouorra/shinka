import { describe, expect, it } from 'vitest';
import type { LocalWriter, RowValues } from '@shinka/sync';
import {
  captureInsight,
  insightsOf,
  knowledgeCountsOf,
  linksOf,
  readingNowOf,
  removeInsight,
  removeItemWithLinks,
  removeSource,
  researchQuestionOf,
  sourcesOf,
  subquestionsOf,
  timelineOf,
  updateInsight,
  updateResearchQuestion,
  type KnowledgeItemRow,
  type LinkRow,
} from '../src/lenses/knowledge/data';
import {
  EMPTY_SOURCE,
  fieldsOfSource,
  fieldsOfTimelineEntry,
  parseInsightFields,
  parseQuestionText,
  parseSourceFields,
  parseTimelineFields,
} from '../src/lenses/knowledge/forms';
import { progressText, sourceShortLabel } from '../src/lenses/knowledge/labels';
import { itemsLabel, type QuestRow } from '../src/quests/rows';

const QUEST = '0193d0b0-0000-7000-8000-00000000c001';
const NOTE = '0193d0b0-0000-7000-8000-00000000c0de';
const CONTEXT = { now: '2026-12-22T21:30:00.000Z', timeZone: 'Europe/Berlin' };

function item(id: string, kind: string, payload: unknown, options: { done?: boolean; position?: number; updatedAt?: string } = {}): KnowledgeItemRow {
  return {
    id,
    kind,
    position: options.position ?? 0,
    done: options.done === true ? 1 : 0,
    payload: JSON.stringify(payload),
    updated_at: options.updatedAt ?? null,
  };
}

describe('Zeilen der Wissens-Lens', () => {
  it('liest Quellen, Teilfragen und die Zeitleiste und lässt Unlesbares weg', () => {
    const rows = [
      item('s1', 'source', { v: 1, title: 'Weimar 1918–1933', sourceType: 'book', pagesTotal: 600, pagesRead: 228 }),
      item('s2', 'source', { v: 2, title: '', sourceType: 'book' }),
      item('q1', 'subquestion', { v: 2, text: 'Welche Rolle spielte Artikel 48?' }, { done: true }),
      item('q2', 'subquestion', { v: 1, text: 'Wie wirkten die Präsidialkabinette?', answered: true }, { position: 1 }),
      item('t1', 'timeline_entry', { v: 1, year: 1933, text: 'Ermächtigungsgesetz' }, { position: 0 }),
      item('t2', 'timeline_entry', { v: 1, year: 1919, text: 'Die Verfassung tritt in Kraft.' }, { position: 1 }),
      item('t3', 'timeline_entry', { v: 1, year: -44, text: 'Caesar stirbt.' }, { position: 2 }),
    ];
    expect(sourcesOf(rows).map((source) => [source.id, source.payload.v])).toEqual([['s1', 2]]);
    // Eine Teilfrage der Version 1 gilt als offen: Beantwortet ist seit ADR 0025 der Haken der Zeile.
    expect(subquestionsOf(rows)).toEqual([
      { id: 'q1', position: 0, text: 'Welche Rolle spielte Artikel 48?', answered: true },
      { id: 'q2', position: 1, text: 'Wie wirkten die Präsidialkabinette?', answered: false },
    ]);
    expect(timelineOf(rows).map((entry) => entry.payload.year)).toEqual([-44, 1919, 1933]);
  });

  it('liest Erkenntnisse mit Tags; eine leere Stelle gilt als keine', () => {
    expect(
      insightsOf([
        { id: 'n1', source_item_id: 's1', body: 'Artikel 48 erlaubte Notverordnungen.', page: 'S. 112', tags: '["Verfassung","Exekutive"]', created_at: null },
        { id: 'n2', source_item_id: null, body: 'These', page: ' ', tags: null, created_at: null },
      ]),
    ).toEqual([
      { id: 'n1', sourceId: 's1', body: 'Artikel 48 erlaubte Notverordnungen.', place: 'S. 112', tags: ['Verfassung', 'Exekutive'] },
      { id: 'n2', sourceId: null, body: 'These', place: null, tags: [] },
    ]);
  });

  it('markiert die zuletzt geänderte angefangene Quelle als die, die du gerade liest', () => {
    const sources = sourcesOf([
      item('alt', 'source', { v: 2, title: 'Alt', sourceType: 'book', pagesTotal: 100, pagesRead: 50 }, { updatedAt: '2026-12-20 10:00:00+00' }),
      item('neu', 'source', { v: 2, title: 'Neu', sourceType: 'web', percentRead: 10 }, { updatedAt: '2026-12-22T09:00:00.000Z' }),
      item('fertig', 'source', { v: 2, title: 'Fertig', sourceType: 'video', percentRead: 100 }, { updatedAt: '2026-12-22T10:00:00.000Z' }),
      item('offen', 'source', { v: 2, title: 'Offen', sourceType: 'paper' }, { updatedAt: '2026-12-22T11:00:00.000Z' }),
    ]);
    expect(readingNowOf(sources)).toBe('neu');
    expect(readingNowOf(sources.filter((source) => source.id === 'fertig' || source.id === 'offen'))).toBeNull();
  });

  it('zählt Verknüpfungen einmal, in beide Richtungen und nur zu Zeilen, die es gibt', () => {
    const rows: LinkRow[] = [
      { id: 'l1', note_id: 'n1', target_note_id: null, target_item_id: 'q1' },
      // Dieselbe Verknüpfung, auf einem zweiten Gerät angelegt.
      { id: 'l2', note_id: 'n1', target_note_id: null, target_item_id: 'q1' },
      { id: 'l3', note_id: 'n2', target_note_id: null, target_item_id: 'q1' },
      { id: 'l4', note_id: 'n1', target_note_id: 'n2', target_item_id: null },
      { id: 'l5', note_id: 'n2', target_note_id: 'n1', target_item_id: null },
      { id: 'l6', note_id: 'n1', target_note_id: null, target_item_id: 'weg' },
      { id: 'l7', note_id: 'weg', target_note_id: null, target_item_id: 'q1' },
    ];
    const links = linksOf(rows, new Set(['n1', 'n2']), new Set(['q1', 't1']));
    expect([...(links.notesOfItem.get('q1') ?? [])]).toEqual(['n1', 'n2']);
    expect([...(links.itemsOfNote.get('n1') ?? [])]).toEqual(['q1']);
    expect([...(links.notesOfNote.get('n1') ?? [])]).toEqual(['n2']);
    expect([...(links.notesOfNote.get('n2') ?? [])]).toEqual(['n1']);
    expect(links.notesOfItem.has('weg')).toBe(false);
  });

  it('beschriftet Liste und Board mit Teilfragen und Lesefortschritt', () => {
    const counts = knowledgeCountsOf([
      { quest_id: 'a', kind: 'subquestion', done: 1, payload: JSON.stringify({ v: 2, text: 'Eins' }) },
      { quest_id: 'a', kind: 'subquestion', done: 0, payload: JSON.stringify({ v: 2, text: 'Zwei' }) },
      { quest_id: 'a', kind: 'source', done: 0, payload: JSON.stringify({ v: 2, title: 'Buch', sourceType: 'book', pagesTotal: 200, pagesRead: 50 }) },
      { quest_id: 'a', kind: 'source', done: 0, payload: JSON.stringify({ v: 2, title: 'Seite', sourceType: 'web', percentRead: 75 }) },
      { quest_id: 'b', kind: 'source', done: 0, payload: JSON.stringify({ v: 1, title: 'Clean Code', sourceType: 'book', pagesTotal: 450 }) },
      { quest_id: 'c', kind: 'subquestion', done: 0, payload: 'kaputt' },
    ]);
    expect(counts).toEqual([
      { quest_id: 'a', total: 2, done: 1, label: '1 von 2 Teilfragen · 50 % gelesen' },
      { quest_id: 'b', total: 0, done: 0, label: '0 % gelesen' },
    ]);
    expect(itemsLabel('knowledge', counts[0]!)).toBe('1 von 2 Teilfragen · 50 % gelesen');
    expect(itemsLabel('knowledge', { quest_id: 'x', total: 0, done: 0 })).toBeNull();
  });

  it('beschriftet Quellen kurz und zeigt den Fortschritt in Seiten oder Prozent', () => {
    const [book, web] = sourcesOf([
      item('s1', 'source', { v: 2, title: 'Weimar 1918–1933. Die Geschichte der ersten deutschen Demokratie', author: 'Heinrich August Winkler', sourceType: 'book', pagesTotal: 600, pagesRead: 228 }),
      item('s2', 'source', { v: 2, title: 'Verfassung des Deutschen Reichs', sourceType: 'primary', percentRead: 40 }),
    ]);
    expect(sourceShortLabel(book!)).toBe('Winkler, Weimar 1918–1933. Die…');
    expect(sourceShortLabel(web!)).toBe('Verfassung des Deutschen Reichs');
    expect(progressText(book!.payload)).toBe('228 von 600 Seiten · 38 %');
    expect(progressText(web!.payload)).toBe('40 % gelesen');
  });
});

describe('Formulare der Wissens-Lens', () => {
  it('prüft Fragen und Erkenntnisse', () => {
    expect(parseQuestionText('  Warum  scheiterte Weimar? ', 'Forschungsfrage')).toEqual({ ok: true, value: 'Warum scheiterte Weimar?' });
    expect(parseQuestionText(' ', 'Teilfrage')).toEqual({ ok: false, message: 'Formulier die Teilfrage in einer Zeile.' });
    expect(parseQuestionText('x'.repeat(301), 'Teilfrage')).toEqual({ ok: false, message: 'Die Teilfrage hat höchstens 300 Zeichen.' });
    expect(parseInsightFields({ body: ' Zeile eins\nZeile zwei ', place: ' S. 112 ', tags: 'Verfassung, verfassung; Exekutive' })).toEqual({
      ok: true,
      value: { body: 'Zeile eins\nZeile zwei', place: 'S. 112', tags: ['Verfassung', 'Exekutive'] },
    });
    expect(parseInsightFields({ body: '  ', place: '', tags: '' })).toEqual({ ok: false, message: 'Schreib die Erkenntnis in ein paar Worten auf.' });
    expect(parseInsightFields({ body: 'x', place: 'y'.repeat(61), tags: '' })).toMatchObject({ ok: false });
  });

  it('prüft Quellen: Seiten, wenn die Seitenzahl bekannt ist, sonst Prozent', () => {
    expect(parseSourceFields({ ...EMPTY_SOURCE, title: ' Weimar ', author: 'Winkler', pagesTotal: '600', progress: '228' })).toEqual({
      ok: true,
      value: { v: 2, title: 'Weimar', author: 'Winkler', sourceType: 'book', pagesTotal: 600, pagesRead: 228 },
    });
    expect(parseSourceFields({ ...EMPTY_SOURCE, sourceType: 'video', title: 'Vortrag', progress: '40 %' })).toEqual({
      ok: true,
      value: { v: 2, title: 'Vortrag', sourceType: 'video', percentRead: 40 },
    });
    expect(parseSourceFields({ ...EMPTY_SOURCE, title: 'Buch', pagesTotal: '1.200' })).toMatchObject({ ok: true, value: { pagesTotal: 1200 } });
    expect(parseSourceFields({ ...EMPTY_SOURCE, title: '' })).toEqual({ ok: false, message: 'Gib der Quelle einen Titel.' });
    expect(parseSourceFields({ ...EMPTY_SOURCE, title: 'Buch', pagesTotal: '0' })).toEqual({ ok: false, message: 'Seitenzahl: eine ganze Zahl von 1 bis 100.000.' });
    expect(parseSourceFields({ ...EMPTY_SOURCE, title: 'Buch', pagesTotal: '300', progress: '301' })).toEqual({
      ok: false,
      message: 'Gelesen: eine ganze Zahl von 0 bis 300 Seiten.',
    });
    expect(parseSourceFields({ ...EMPTY_SOURCE, title: 'Seite', progress: '120' })).toEqual({ ok: false, message: 'Gelesen: eine ganze Zahl von 0 bis 100 Prozent.' });
    const [source] = sourcesOf([item('s1', 'source', { v: 2, title: 'Weimar', sourceType: 'book', pagesTotal: 600, pagesRead: 228 })]);
    expect(parseSourceFields(fieldsOfSource(source!.payload))).toEqual({ ok: true, value: source!.payload });
  });

  it('prüft Einträge der Zeitleiste, auch vor Christus', () => {
    expect(parseTimelineFields({ year: '44 v. Chr.', dateLabel: ' 15. März ', text: 'Caesar stirbt.' })).toEqual({
      ok: true,
      value: { v: 1, year: -44, dateLabel: '15. März', text: 'Caesar stirbt.' },
    });
    expect(parseTimelineFields({ year: 'neunzehnhundert', dateLabel: '', text: 'x' })).toEqual({ ok: false, message: 'Jahr: etwa 1919 oder 44 v. Chr.' });
    expect(parseTimelineFields({ year: '1919', dateLabel: '', text: ' ' })).toEqual({ ok: false, message: 'Schreib in einer Zeile, was geschah.' });
    const entry = { v: 1 as const, year: -500, text: 'Reformen des Kleisthenes' };
    expect(parseTimelineFields(fieldsOfTimelineEntry(entry))).toEqual({ ok: true, value: entry });
  });
});

/** Schreiber und Datenbank zum Mitlesen: hält fest, was die Aktionen schreiben würden. */
function fakeStore(earnedKeys: readonly string[] = []) {
  const writes: [string, string, string | null, RowValues][] = [];
  const writer: LocalWriter = {
    insert: (table, values) => {
      writes.push(['insert', table, null, values]);
      return Promise.resolve(table === 'notes' ? NOTE : `neu-${writes.length}`);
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
    getAll: <T,>(sql: string, parameters: unknown[] = []) =>
      Promise.resolve((sql.includes('dedup_key = ?') && earnedKeys.includes(parameters[0] as string) ? [{ id: 'e1' }] : []) as T[]),
  };
  return { writer, database, writes };
}

describe('Erkenntnisse schreiben', () => {
  const draft = { body: 'Artikel 48 erlaubte Notverordnungen.', sourceId: 's1', place: 'S. 112', tags: ['Verfassung'], itemIds: ['q1', 't1'], noteIds: ['n2'] };

  it('legt erst die Notiz an, dann ihre Verknüpfungen und das Ereignis mit 15 KNW', async () => {
    const store = fakeStore();
    expect(await captureInsight(store, QUEST, draft, CONTEXT)).toEqual({ noteId: NOTE, xp: true });
    expect(store.writes.map(([op, table]) => `${op} ${table}`)).toEqual([
      'insert notes',
      'insert note_links',
      'insert note_links',
      'insert note_links',
      'insert events',
    ]);
    expect(store.writes[0]![3]).toEqual({ quest_id: QUEST, source_item_id: 's1', body: draft.body, page: 'S. 112', tags: ['Verfassung'] });
    expect(store.writes.slice(1, 4).map(([, , , values]) => values)).toEqual([
      { note_id: NOTE, target_note_id: null, target_item_id: 'q1' },
      { note_id: NOTE, target_note_id: null, target_item_id: 't1' },
      { note_id: NOTE, target_note_id: 'n2', target_item_id: null },
    ]);
    expect(store.writes[4]![3]).toMatchObject({
      type: 'knowledge.insight_captured',
      dedup_key: `knowledge.insight_captured:${NOTE}`,
      local_day: '2026-12-22',
      payload: { v: 1, questId: QUEST, noteId: NOTE },
    });
  });

  it('schreibt kein zweites Ereignis, wenn es die XP dieser Erkenntnis schon gab', async () => {
    const store = fakeStore([`knowledge.insight_captured:${NOTE}`]);
    expect(await captureInsight(store, QUEST, { ...draft, itemIds: [], noteIds: [] }, CONTEXT)).toEqual({ noteId: NOTE, xp: false });
    expect(store.writes.map(([op, table]) => `${op} ${table}`)).toEqual(['insert notes']);
  });

  it('gleicht Verknüpfungen beim Ändern ab: abgewählte in beide Richtungen weg, neue dazu', async () => {
    const store = fakeStore();
    const links: LinkRow[] = [
      { id: 'l1', note_id: 'n1', target_note_id: null, target_item_id: 'q1' },
      { id: 'l2', note_id: 'n1', target_note_id: null, target_item_id: 'q2' },
      { id: 'l3', note_id: 'n3', target_note_id: 'n1', target_item_id: null },
      { id: 'l4', note_id: 'n1', target_note_id: 'n2', target_item_id: null },
      { id: 'l5', note_id: 'n9', target_note_id: null, target_item_id: 'q2' },
    ];
    await updateInsight(store.writer, 'n1', { ...draft, itemIds: ['q1', 't1'], noteIds: ['n2'] }, links);
    expect(store.writes).toEqual([
      ['update', 'notes', 'n1', { source_item_id: 's1', body: draft.body, page: 'S. 112', tags: ['Verfassung'] }],
      ['remove', 'note_links', 'l2', {}],
      ['remove', 'note_links', 'l3', {}],
      ['insert', 'note_links', null, { note_id: 'n1', target_note_id: null, target_item_id: 't1' }],
    ]);
  });

  it('löscht eine Erkenntnis samt Verknüpfungen in beide Richtungen und lässt ihr Ereignis stehen', async () => {
    const store = fakeStore();
    await removeInsight(
      store.writer,
      'n1',
      [
        { id: 'l1', note_id: 'n1', target_note_id: null, target_item_id: 'q1' },
        { id: 'l2', note_id: 'n2', target_note_id: 'n1', target_item_id: null },
        { id: 'l3', note_id: 'n2', target_note_id: null, target_item_id: 'q1' },
      ],
    );
    expect(store.writes.map(([op, table, id]) => `${op} ${table} ${id}`)).toEqual(['remove note_links l1', 'remove note_links l2', 'remove notes n1']);
  });

  it('entfernt Teilfragen samt Verknüpfungen; eine Quelle mit Erkenntnissen bleibt', async () => {
    const store = fakeStore();
    await removeItemWithLinks(store.writer, 'q1', [
      { id: 'l1', note_id: 'n1', target_note_id: null, target_item_id: 'q1' },
      { id: 'l2', note_id: 'n1', target_note_id: null, target_item_id: 't1' },
    ]);
    expect(store.writes.map(([op, table, id]) => `${op} ${table} ${id}`)).toEqual(['remove note_links l1', 'remove quest_items q1']);

    const source = { id: 's1', payload: { v: 2 as const, title: 'Weimar', sourceType: 'book' as const } };
    const kept = fakeStore();
    const insights = insightsOf([
      { id: 'n1', source_item_id: 's1', body: 'a', page: null, tags: '[]', created_at: null },
      { id: 'n2', source_item_id: 's1', body: 'b', page: null, tags: '[]', created_at: null },
    ]);
    expect(await removeSource(kept.writer, source, insights)).toBe('„Weimar“ bleibt: 2 Erkenntnisse stammen aus dieser Quelle.');
    expect(kept.writes).toEqual([]);
    const gone = fakeStore();
    expect(await removeSource(gone.writer, source, insights.slice(2))).toBeNull();
    expect(gone.writes).toEqual([['remove', 'quest_items', 's1', {}]]);
  });

  it('liest und schreibt die Forschungsfrage in der Nutzlast der Quest', async () => {
    const quest = { title: 'Weimar', payload: JSON.stringify({ v: 1, researchQuestion: 'Warum scheiterte Weimar?' }) } as Pick<QuestRow, 'title' | 'payload'>;
    expect(researchQuestionOf(quest)).toBe('Warum scheiterte Weimar?');
    expect(researchQuestionOf({ title: 'Weimar', payload: null })).toBe('Weimar');
    const store = fakeStore();
    await updateResearchQuestion(store.writer, QUEST, 'Was lernte das Grundgesetz?');
    expect(store.writes).toEqual([['update', 'quests', QUEST, { lens: 'knowledge', payload: { v: 1, researchQuestion: 'Was lernte das Grundgesetz?' } }]]);
  });
});
