import { describe, expect, it } from 'vitest';
import type { AnyDomainEvent } from '@shinka/core';
import {
  MAP,
  MAX_STARS,
  collectionLabel,
  collectionsOf,
  dayLabel,
  daysLine,
  focusLine,
  pathsOf,
  questOfEvent,
  readingLabel,
  readingListOf,
  starHitSizes,
  starMapOf,
  stepsByQuest,
  topicsOf,
  type ExploreEntry,
  type ExploreItem,
  type ExploreNote,
  type ExploreQuest,
  type Topic,
} from '../src/explore/explore';

let eventId = 0;
function event(type: string, localDay: string, payload: Record<string, unknown>, dedupKey: string | null = null): AnyDomainEvent {
  eventId += 1;
  return {
    id: `e${String(eventId).padStart(5, '0')}`,
    userId: 'u1',
    type,
    occurredAt: `${localDay}T12:00:00Z`,
    localDay,
    dedupKey,
    payload: { v: 1, ...payload },
  } as AnyDomainEvent;
}

const QUESTS: ExploreQuest[] = [
  { id: 'q-weimar', title: 'Weimarer Republik', lens: 'knowledge', status: 'open', tags: '["Verfassung"]' },
  { id: 'q-sync', title: 'Sync-Engine bauen', lens: 'dev', status: 'active' },
  { id: 'q-es', title: 'Spanisch', lens: 'language', status: 'open' },
  { id: 'q-train', title: 'Bankdrücken', lens: 'fitness', status: 'open' },
  { id: 'q-zimmer', title: 'Zimmer aufräumen', lens: 'general', status: 'done' },
  { id: 'q-alt', title: 'Erledigte Recherche', lens: 'knowledge', status: 'done' },
  { id: 'q-fertig', title: 'Fertiges Projekt', lens: 'dev', status: 'done' },
];

function item(id: string, questId: string, kind: string, position: number, done: boolean, payload: unknown, updatedAt = '2026-12-20T10:00:00Z'): ExploreItem {
  return { id, quest_id: questId, kind, position, done, payload: JSON.stringify(payload), updated_at: updatedAt };
}

const ITEMS: ExploreItem[] = [
  item('s1', 'q-weimar', 'subquestion', 0, true, { v: 2, text: 'Wie entstand die Verfassung?' }),
  item('s2', 'q-weimar', 'subquestion', 1, false, { v: 2, text: 'Was regelte Artikel 48?' }),
  item('s3', 'q-weimar', 'subquestion', 2, false, { v: 2, text: 'Warum scheiterte die Republik?' }),
  item('d2', 'q-sync', 'step', 1, false, { v: 1, title: 'Konflikte pro Feld' }),
  item('d1', 'q-sync', 'step', 0, true, { v: 1, title: 'Schema anlegen' }),
  item('f1', 'q-fertig', 'step', 0, true, { v: 1, title: 'Alles erledigt' }),
  item('f2', 'q-fertig', 'step', 1, false, { v: 1, title: 'Liegen gelassen' }),
  item('src-a', 'q-weimar', 'source', 0, false, { v: 2, title: 'Weimar 1918–1933', author: 'Heinrich August Winkler', sourceType: 'book', pagesTotal: 200, pagesRead: 80 }, '2026-12-24T09:00:00Z'),
  item('src-b', 'q-weimar', 'source', 1, false, { v: 2, title: 'Die überforderte Republik', sourceType: 'book', pagesTotal: 100, pagesRead: 10 }, '2026-12-22T09:00:00Z'),
  item('src-c', 'q-alt', 'source', 0, false, { v: 2, title: 'Gelesenes Buch', sourceType: 'book', percentRead: 100 }, '2026-12-23T09:00:00Z'),
  item('src-d', 'q-weimar', 'source', 2, false, { v: 2, title: 'Gemerkter Aufsatz', sourceType: 'article' }, '2026-12-21T09:00:00Z'),
];

const CARDS = new Map([
  ['card-1', 'q-es'],
  ['card-2', 'q-es'],
]);

describe('Themen der Wissenskarte (ADR 0032, Punkte 4 und 5)', () => {
  it('ordnet Ereignisse über Quest oder Karte einem Thema zu, Rasttage keinem', () => {
    expect(questOfEvent(event('dev.step_completed', '2026-12-20', { questId: 'q-sync', itemId: 'd1' }), CARDS)).toBe('q-sync');
    expect(questOfEvent(event('language.card_reviewed', '2026-12-20', { cardId: 'card-2', rating: 3, method: 'flashcard' }), CARDS)).toBe('q-es');
    expect(questOfEvent(event('language.card_recognized', '2026-12-20', { cardId: 'card-9', day: '2026-12-20', method: 'matching' }), CARDS)).toBeNull();
    expect(questOfEvent(event('focus.session_completed', '2026-12-20', { questId: null, minutes: 25 }), CARDS)).toBeNull();
    expect(questOfEvent(event('rhythm.rest_day_set', '2026-12-20', { day: '2026-12-20', rest: true }), CARDS)).toBeNull();
  });

  it('zählt aktive Tage und Fokuszeit je Thema; allgemeine Quests sind keine Themen', () => {
    const steps = stepsByQuest(QUESTS, ITEMS);
    const focus = event('focus.session_completed', '2026-12-23', { questId: 'q-sync', minutes: 50 });
    const events = [
      event('dev.step_completed', '2026-12-20', { questId: 'q-sync', itemId: 'd1' }, 'dev.step_completed:d1'),
      // Dasselbe Ereignis zweimal, etwa von zwei Geräten: zählt einmal.
      focus,
      focus,
      event('focus.session_completed', '2026-12-24', { questId: 'q-sync', minutes: 25 }),
      event('language.card_reviewed', '2026-12-21', { cardId: 'card-1', rating: 3, method: 'flashcard' }),
      event('language.card_reviewed', '2026-12-21', { cardId: 'card-2', rating: 1, method: 'typing' }),
      event('knowledge.insight_captured', '2026-12-22', { questId: 'q-weimar', noteId: 'n1' }),
      event('quest.completed', '2026-12-22', { questId: 'q-zimmer', occurrence: 'once', stat: 'GRW', effortMinutes: 0 }),
      event('rhythm.rest_day_set', '2026-12-24', { day: '2026-12-24', rest: true }),
    ];
    const topics = topicsOf({ quests: QUESTS, events, questOfCard: CARDS, tagsOfQuest: new Map([['q-es', ['Reisen', 'verfassung']]]), steps });
    expect(topics.map((topic) => [topic.id, topic.activeDays, topic.lastDay, topic.focusMinutes])).toEqual([
      ['q-sync', 3, '2026-12-24', 75],
      ['q-weimar', 1, '2026-12-22', 0],
      ['q-es', 1, '2026-12-21', 0],
      ['q-train', 0, null, 0],
      ['q-alt', 0, null, 0],
      ['q-fertig', 0, null, 0],
    ]);
    const weimar = topics.find((topic) => topic.id === 'q-weimar')!;
    expect([weimar.stat, weimar.next, weimar.tags]).toEqual(['KNW', 'Was regelte Artikel 48?', ['Verfassung']]);
    // Tags derselben Schreibweise zählen einmal; die erste Schreibweise bleibt.
    expect(topics.find((topic) => topic.id === 'q-es')!.tags).toEqual(['Reisen', 'verfassung']);
    expect(topics.find((topic) => topic.id === 'q-alt')!.done).toBe(true);
  });
});

function topic(id: string, stat: Topic['stat'], activeDays: number, tags: string[] = []): Topic {
  return { id, title: id, stat, done: false, activeDays, lastDay: activeDays > 0 ? '2026-12-24' : null, focusMinutes: 0, tags, next: null };
}

describe('Karte (ADR 0032, Punkte 6 und 7)', () => {
  it('legt Themen fest in ihren Sektor; je aktiver, desto größer und heller', () => {
    const map = starMapOf([topic('dev', 'DEV', 9), topic('fit', 'FIT', 4), topic('lng', 'LNG', 1), topic('neu', 'KNW', 0)]);
    const at = new Map(map.stars.map((star) => [star.topic.id, star]));
    // DEV oben, FIT rechts oben, LNG rechts unten, KNW links unten: die Reihenfolge des Radars.
    expect(at.get('dev')!.x).toBe(MAP.cx);
    expect(at.get('dev')!.y).toBeLessThan(MAP.cy);
    expect(at.get('fit')!.x).toBeGreaterThan(MAP.cx);
    expect(at.get('lng')!.y).toBeGreaterThan(MAP.cy);
    expect(at.get('neu')!.x).toBeLessThan(MAP.cx);
    expect([at.get('dev')!.r, at.get('dev')!.brightness]).toEqual([14, 1]);
    expect(at.get('fit')!.r).toBeLessThan(at.get('dev')!.r);
    expect(at.get('lng')!.brightness).toBeLessThan(at.get('fit')!.brightness);
    expect([at.get('neu')!.r, at.get('neu')!.brightness]).toEqual([4, 0.35]);
    for (const star of map.stars) {
      expect(star.x).toBeGreaterThan(0);
      expect(star.x).toBeLessThan(MAP.width);
      expect(star.y).toBeGreaterThan(0);
      expect(star.y).toBeLessThan(MAP.height);
    }
    // Gleiche Daten, gleiche Karte.
    expect(starMapOf([topic('dev', 'DEV', 9), topic('fit', 'FIT', 4), topic('lng', 'LNG', 1), topic('neu', 'KNW', 0)])).toEqual(map);
  });

  it('verbindet Themen nur über gemeinsame Tags, in jeder Schreibweise', () => {
    const map = starMapOf([
      topic('weimar', 'KNW', 5, ['Verfassung', 'Geschichte']),
      topic('es', 'LNG', 3, ['verfassung']),
      topic('sync', 'DEV', 2, ['Datenbanken']),
    ]);
    expect(map.links).toEqual([{ a: 'weimar', b: 'es', tags: ['Verfassung'] }]);
  });

  it('zeigt höchstens 24 Sterne und zählt die übrigen', () => {
    const many = Array.from({ length: MAX_STARS + 3 }, (_, index) => topic(`t${index}`, 'KNW', 30 - index));
    const map = starMapOf(many);
    expect([map.stars.length, map.hidden]).toEqual([MAX_STARS, 3]);
    const places = new Set(map.stars.map((star) => `${star.x}:${star.y}`));
    expect(places.size).toBe(MAX_STARS);
  });
});

describe('Tippbare Flächen der Sterne (ADR 0042)', () => {
  /** Zwei Quadrate mit den Mittelpunkten der Sterne überlappen, wenn sie sich in beiden Richtungen überschneiden. */
  function overlapping(map: ReturnType<typeof starMapOf>, factor: number, sizes: readonly number[]): string[] {
    const found: string[] = [];
    map.stars.forEach((a, i) => {
      map.stars.forEach((b, j) => {
        const reach = (sizes[i]! + sizes[j]!) / 2;
        if (i < j && Math.abs(a.x - b.x) * factor < reach - 1e-9 && Math.abs(a.y - b.y) * factor < reach - 1e-9) {
          found.push(`${a.topic.id}/${b.topic.id}`);
        }
      });
    });
    return found;
  }

  it('geben einzelnen und weit entfernten Sternen die volle Fläche von 44 Pixeln', () => {
    expect(starHitSizes([{ x: 180, y: 150 }], 1, 44)).toEqual([44]);
    expect(starHitSizes([{ x: 0, y: 0 }, { x: 100, y: 0 }], 1, 44)).toEqual([44, 44]);
  });

  it('verkleinern nahe Sterne so, dass sich keine Flächen überlappen, auch schräg und auf schmalen Bildschirmen', () => {
    expect(starHitSizes([{ x: 0, y: 0 }, { x: 20, y: 20 }], 1, 44).map((size) => Math.round(size * 10) / 10)).toEqual([20, 20]);
    const crowded = starMapOf(Array.from({ length: MAX_STARS }, (_, index) => topic(`t${index}`, index % 2 === 0 ? 'KNW' : 'FIT', 24 - index)));
    for (const factor of [0.8, 0.92, 1, 1.6]) {
      const sizes = starHitSizes(crowded.stars, factor, 44);
      expect(overlapping(crowded, factor, sizes)).toEqual([]);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(44);
    }
    // Die Sterne des Browser-Tests von Explore: Fitness mit drei Themen, die sich bei 44 Pixeln überlappten.
    const usual = starMapOf([topic('bank', 'FIT', 3), topic('rudern', 'FIT', 2), topic('knie', 'FIT', 1), topic('dev', 'DEV', 2)]);
    const sizes = starHitSizes(usual.stars, 0.92, 44);
    expect(overlapping(usual, 0.92, sizes)).toEqual([]);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(20);
  });
});

describe('Lernpfade und Leseliste (ADR 0032, Punkte 9 und 10)', () => {
  it('zeigt offene Wissens- und Dev-Quests mit Schritten, die zuletzt aktiven zuerst', () => {
    const steps = stepsByQuest(QUESTS, ITEMS);
    const topics = [
      { ...topic('q-weimar', 'KNW', 2), lastDay: '2026-12-20' },
      { ...topic('q-sync', 'DEV', 1), lastDay: '2026-12-24' },
    ];
    expect(pathsOf(QUESTS, steps, topics)).toEqual([
      { questId: 'q-sync', title: 'Sync-Engine bauen', stat: 'DEV', done: 1, total: 2, next: 'Konflikte pro Feld' },
      { questId: 'q-weimar', title: 'Weimarer Republik', stat: 'KNW', done: 1, total: 3, next: 'Was regelte Artikel 48?' },
    ]);
  });

  it('liest du, angefangen, noch nicht begonnen und gelesen, gelesene am Ende', () => {
    const list = readingListOf(ITEMS);
    expect(list.map((entry) => [entry.id, entry.state, readingLabel(entry), entry.questId])).toEqual([
      ['src-a', 'reading', 'liest du, 40 %', 'q-weimar'],
      ['src-b', 'started', 'angefangen, 10 %', 'q-weimar'],
      ['src-d', 'unread', 'noch nicht begonnen', 'q-weimar'],
      ['src-c', 'finished', 'gelesen', 'q-alt'],
    ]);
    expect(list[0]!.author).toBe('Heinrich August Winkler');
  });
});

describe('Sammlungen (ADR 0032, Punkt 11)', () => {
  const notes: ExploreNote[] = [
    { id: 'n1', quest_id: 'q-weimar', body: 'Artikel 48 erlaubte Notverordnungen.\nMehr dazu später.', tags: '["Verfassung", "Weimar"]' },
    { id: 'n2', quest_id: 'q-weimar', body: 'Die Republik hatte keine Sperrklausel.', tags: '["verfassung"]' },
    { id: 'n3', quest_id: 'q-weimar', body: 'Nur ein Tag allein.', tags: '["Einzeln"]' },
  ];
  const entries: ExploreEntry[] = [
    {
      id: 'v1',
      language_id: 'l-es',
      language_name: 'Spanisch',
      daily_quest_id: 'q-es',
      payload: JSON.stringify({ v: 1, fields: [{ key: 'word', value: 'la constitución' }, { key: 'meaning', value: 'die Verfassung' }] }),
      tags: '["Verfassung"]',
    },
    { id: 'v2', language_id: 'l-es', language_name: 'Spanisch', daily_quest_id: 'q-es', payload: 'kaputt', tags: '["Weimar"]' },
  ];

  it('fasst Erkenntnisse und Einträge mit demselben Tag zusammen, ab zwei, nach Anzahl', () => {
    const collections = collectionsOf(notes, entries, new Map([['q-weimar', 'Weimarer Republik']]));
    expect(collections.map((collection) => [collection.key, collectionLabel(collection)])).toEqual([
      ['verfassung', '2 Erkenntnisse und 1 Eintrag zu „Verfassung“'],
      ['weimar', '1 Erkenntnis und 1 Eintrag zu „Weimar“'],
    ]);
    expect(collections[0]!.items.map((entry) => [entry.kind, entry.text, entry.context, entry.questId, entry.languageId])).toEqual([
      ['note', 'Artikel 48 erlaubte Notverordnungen.', 'Weimarer Republik', 'q-weimar', null],
      ['note', 'Die Republik hatte keine Sperrklausel.', 'Weimarer Republik', 'q-weimar', null],
      ['entry', 'la constitución – die Verfassung', 'Spanisch', null, 'l-es'],
    ]);
    expect(collectionLabel({ tag: 'Kanji', notes: 0, entries: 31 })).toBe('31 Einträge zu „Kanji“');
  });
});

describe('Texte der Auswahl (ADR 0032, Punkt 8)', () => {
  it('nennt aktive Tage, den letzten Tag und die Fokuszeit', () => {
    expect(daysLine({ activeDays: 12, lastDay: '2026-12-25' }, '2026-12-25')).toBe('An 12 Tagen dran, zuletzt heute.');
    expect(daysLine({ activeDays: 1, lastDay: '2026-12-24' }, '2026-12-25')).toBe('An einem Tag dran, zuletzt gestern.');
    expect(daysLine({ activeDays: 0, lastDay: null }, '2026-12-25')).toBe('Noch nichts eingetragen.');
    expect(daysLine({ activeDays: 2, lastDay: '2026-12-21' }, '2026-12-25')).toBe('An 2 Tagen dran, zuletzt am 21.12.');
    expect(daysLine({ activeDays: 4, lastDay: '2025-12-21' }, '2026-01-02')).toBe('An 4 Tagen dran, zuletzt am 21.12.2025.');
    expect(dayLabel('2026-12-03', '2026-12-25')).toBe('am 03.12.');
    expect(dayLabel('2025-11-30', '2026-01-02')).toBe('am 30.11.2025');
    expect([focusLine(0), focusLine(45), focusLine(120), focusLine(200)]).toEqual([null, '45 Min. Fokus', '2 Std. Fokus', '3 Std. 20 Min. Fokus']);
  });
});
