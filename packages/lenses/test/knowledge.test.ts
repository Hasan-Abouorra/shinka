import { describe, expect, it } from 'vitest';
import {
  captureQuest,
  compareTimeline,
  insightCapturedEvent,
  itemPayloads,
  parsePayload,
  parseYear,
  questDraft,
  readingProgress,
  researchLabel,
  sourcePercent,
  sourceProblem,
  sourceTitleOf,
  stepProgress,
  timelineWhen,
  yearLabel,
  type SourcePayload,
} from '../src';

const TODAY = '2026-12-22';
const QUEST = '0193a5b0-7c00-7000-8000-00000000c001';
const NOTE = '0193a5b0-7c00-7000-8000-00000000c0de';

function source(overrides: Partial<SourcePayload> = {}): SourcePayload {
  return { v: 2, title: 'Weimar 1918–1933', sourceType: 'book', ...overrides };
}

describe('Lesefortschritt', () => {
  it('zählt mit Seitenzahl in Seiten, sonst in Prozent', () => {
    expect(sourcePercent(source({ pagesTotal: 600, pagesRead: 228 }))).toBe(38);
    expect(sourcePercent(source({ pagesTotal: 600 }))).toBe(0);
    expect(sourcePercent(source({ pagesTotal: 100, pagesRead: 150 }))).toBe(100);
    expect(sourcePercent(source({ sourceType: 'video', percentRead: 45 }))).toBe(45);
    expect(sourcePercent(source({ sourceType: 'web' }))).toBe(0);
  });

  it('meldet Widersprüche zwischen Seiten und Prozent', () => {
    expect(sourceProblem(source({ pagesTotal: 600, pagesRead: 228 }))).toBeNull();
    expect(sourceProblem(source({ pagesRead: 12 }))).toBe('Gelesene Seiten brauchen die Seitenzahl der Quelle.');
    expect(sourceProblem(source({ pagesTotal: 100, pagesRead: 101 }))).toBe('Gelesen sind höchstens 100 Seiten.');
    expect(sourceProblem(source({ pagesTotal: 100, percentRead: 10 }))).toBe('Mit Seitenzahl zählt der Fortschritt in Seiten, nicht in Prozent.');
  });

  it('geht in Seiten oder in 5-Prozent-Schritten weiter und bleibt in den Grenzen', () => {
    expect(stepProgress(source({ pagesTotal: 600, pagesRead: 228 }), 10).pagesRead).toBe(238);
    expect(stepProgress(source({ pagesTotal: 600, pagesRead: 595 }), 10).pagesRead).toBe(600);
    expect(stepProgress(source({ pagesTotal: 600, pagesRead: 3 }), -10).pagesRead).toBe(0);
    expect(stepProgress(source({ sourceType: 'video' }), 1).percentRead).toBe(5);
    expect(stepProgress(source({ sourceType: 'video', percentRead: 37 }), 1).percentRead).toBe(40);
    expect(stepProgress(source({ sourceType: 'video', percentRead: 37 }), -1).percentRead).toBe(35);
    expect(stepProgress(source({ sourceType: 'video', percentRead: 100 }), 1).percentRead).toBe(100);
    expect(stepProgress(source({ sourceType: 'video', percentRead: 0 }), -1).percentRead).toBe(0);
  });

  it('mittelt über alle Quellen und beschriftet die Zeile in Liste und Board', () => {
    expect(readingProgress([])).toBeNull();
    expect(readingProgress([source({ pagesTotal: 600, pagesRead: 228 }), source({ sourceType: 'web', percentRead: 50 }), source({ sourceType: 'paper' })])).toBe(29);
    expect(researchLabel({ total: 5, answered: 2 }, 38)).toBe('2 von 5 Teilfragen · 38 % gelesen');
    expect(researchLabel({ total: 1, answered: 0 }, null)).toBe('0 von 1 Teilfrage');
    expect(researchLabel({ total: 0, answered: 0 }, 0)).toBe('0 % gelesen');
    expect(researchLabel({ total: 0, answered: 0 }, null)).toBeNull();
  });
});

describe('Zeitleiste', () => {
  it('liest Jahre, auch vor Christus', () => {
    expect(parseYear('1919')).toBe(1919);
    expect(parseYear(' 1933 ')).toBe(1933);
    expect(parseYear('-500')).toBe(-500);
    expect(parseYear('500 v. Chr.')).toBe(-500);
    expect(parseYear('500 v.Chr.')).toBe(-500);
    expect(parseYear('44 BC')).toBe(-44);
    expect(parseYear('0')).toBeNull();
    expect(parseYear('12345')).toBeNull();
    expect(parseYear('März 1933')).toBeNull();
    expect(parseYear('')).toBeNull();
  });

  it('zeigt das genauere Datum vor dem Jahr und sortiert nach Jahr', () => {
    expect(yearLabel(1919)).toBe('1919');
    expect(yearLabel(-500)).toBe('500 v. Chr.');
    expect(timelineWhen({ year: 1933 })).toBe('1933');
    expect(timelineWhen({ year: 1933, dateLabel: '24. März 1933' })).toBe('24. März 1933');
    const entries = [
      { id: 'c', position: 0, payload: { year: 1933 } },
      { id: 'a', position: 2, payload: { year: 1919 } },
      { id: 'b', position: 1, payload: { year: 1919 } },
      { id: 'd', position: 3, payload: { year: -500 } },
    ];
    expect([...entries].sort(compareTimeline).map((entry) => entry.id)).toEqual(['d', 'b', 'a', 'c']);
  });
});

describe('Schemas der Wissens-Lens', () => {
  it('hebt Quellen der Version 1 unverändert auf Version 2 und kennt dort Primärquellen', () => {
    const lifted = parsePayload(itemPayloads.source, { v: 1, title: 'Peukert', sourceType: 'book', pagesTotal: 300, pagesRead: 12 });
    expect(lifted).toEqual({ ok: true, fromVersion: 1, payload: { v: 2, title: 'Peukert', sourceType: 'book', pagesTotal: 300, pagesRead: 12 } });
    expect(parsePayload(itemPayloads.source, { v: 2, title: 'Grundgesetz', sourceType: 'primary', percentRead: 20 }).ok).toBe(true);
    expect(parsePayload(itemPayloads.source, { v: 1, title: 'Grundgesetz', sourceType: 'primary' }).ok).toBe(false);
    expect(parsePayload(itemPayloads.source, { v: 2, title: 'Video', sourceType: 'video', percentRead: 101 }).ok).toBe(false);
  });

  it('führt die Antwort einer Teilfrage seit Version 2 im Haken der Zeile', () => {
    expect(parsePayload(itemPayloads.subquestion, { v: 1, text: 'Welche Rolle spielte Artikel 48?', answered: true })).toEqual({
      ok: true,
      fromVersion: 1,
      payload: { v: 2, text: 'Welche Rolle spielte Artikel 48?' },
    });
    expect(parsePayload(itemPayloads.subquestion, { v: 2, text: 'Frage', answered: true }).ok).toBe(false);
  });

  it('prüft Einträge der Zeitleiste', () => {
    expect(parsePayload(itemPayloads.timeline_entry, { v: 1, year: 1919, text: 'Die Weimarer Reichsverfassung tritt in Kraft.' }).ok).toBe(true);
    expect(parsePayload(itemPayloads.timeline_entry, { v: 1, year: -500, dateLabel: 'um 500 v. Chr.', text: 'Kleisthenes' }).ok).toBe(true);
    expect(parsePayload(itemPayloads.timeline_entry, { v: 1, year: 1919.5, text: 'x' }).ok).toBe(false);
    expect(parsePayload(itemPayloads.timeline_entry, { v: 1, year: 1919, text: '' }).ok).toBe(false);
  });
});

describe('Schnellerfassung und Ereignis', () => {
  it('legt bei erkannter Art die Quelle mit an, mit Seitenzahl', () => {
    const draft = questDraft(captureQuest('Buch Clean Code lesen 450 Seiten', { today: TODAY }));
    expect(draft.lens).toBe('knowledge');
    expect(draft.items).toEqual([{ kind: 'source', payload: { v: 2, title: 'Clean Code', sourceType: 'book', pagesTotal: 450 } }]);
    const paper = questDraft(captureQuest('Studie zu Schlaf und Gedächtnis lesen', { today: TODAY }));
    expect(paper.items).toEqual([{ kind: 'source', payload: { v: 2, title: 'Schlaf und Gedächtnis', sourceType: 'paper' } }]);
    expect(questDraft(captureQuest('Recherche Weimarer Republik', { today: TODAY })).items).toEqual([]);
  });

  it('kürzt Lese-Verben, Seitenangabe und vorangestellte Art aus dem Titel der Quelle', () => {
    expect(sourceTitleOf('Buch Clean Code lesen 450 Seiten')).toBe('Clean Code');
    expect(sourceTitleOf('Winkler Weimar weiterlesen')).toBe('Winkler Weimar');
    expect(sourceTitleOf('lesen')).toBe('lesen');
    expect(sourceTitleOf('Artikel: Die Krise der Demokratie')).toBe('Die Krise der Demokratie');
  });

  it('macht eine festgehaltene Erkenntnis zu 15 KNW, einmal je Erkenntnis', () => {
    const event = insightCapturedEvent(QUEST, NOTE, { now: '2026-12-22T23:30:00.000Z', timeZone: 'Europe/Berlin' });
    expect(event).toEqual({
      type: 'knowledge.insight_captured',
      occurredAt: '2026-12-22T23:30:00.000Z',
      localDay: '2026-12-23',
      dedupKey: `knowledge.insight_captured:${NOTE}`,
      payload: { v: 1, questId: QUEST, noteId: NOTE },
    });
  });
});
