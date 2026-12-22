import { describe, expect, it } from 'vitest';
import { captureQuest, templateFor, type LanguageSettings } from '@shinka/lenses';
import type { LocalWriter, RowValues } from '@shinka/sync';
import { cardViewOf, entryMatches, entrySummary } from '../src/languages/cards';
import {
  addEntry,
  createLanguage,
  dailyQuestOpen,
  entryOf,
  entryPayloadOf,
  languageIdFor,
  languageIdOfQuest,
  languageOf,
  recordReview,
  removeEntry,
  tagsOf,
  templateOf,
  updateLanguage,
  type CardRow,
  type Language,
  type ReviewRow,
} from '../src/languages/data';
import { dayLabel, instantOf, intervalLabel, planOf, reviewOf } from '../src/languages/day';
import { paletteEntries } from '../src/quests/palette';
import { itemsLabel } from '../src/quests/rows';

const SPANISH = '0193d0b0-0000-7000-8000-00000000e501';
const ARABIC = '0193d0b0-0000-7000-8000-00000000a201';
const QUEST = '0193d0b0-0000-7000-8000-00000000d001';
const CONTEXT = { now: '2026-12-22T21:30:00.000Z', timeZone: 'Europe/Berlin' };

function language(overrides: Partial<Language> = {}): Language {
  return {
    id: SPANISH,
    name: 'Spanisch',
    code: 'es',
    direction: 'ltr',
    baseLanguage: 'de',
    newCardsPerDay: 2,
    desiredRetention: 0.9,
    ignoreMarks: true,
    dailyQuestId: QUEST,
    ...overrides,
  };
}

/** Schreiber zum Mitlesen: hält fest, was die Aktionen schreiben würden. */
function recorder() {
  const writes: [string, string, string | null, RowValues][] = [];
  const writer: LocalWriter = {
    insert: (table, values, given) => {
      const id = given?.id ?? `neu-${writes.length + 1}`;
      writes.push(['insert', table, id, values]);
      return Promise.resolve(id);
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

describe('Sprachen auf dem Gerät', () => {
  it('liest eine Zeile mit Schreibrichtung aus dem Code und der Quote als Anteil', () => {
    const arabic = languageOf({
      id: ARABIC,
      name: 'Arabisch',
      code: 'ar',
      base_language: 'de',
      new_cards_per_day: 15,
      desired_retention: 85,
      ignore_marks: 0,
      daily_quest_id: null,
      created_at: null,
    });
    expect(arabic).toMatchObject({ direction: 'rtl', newCardsPerDay: 15, desiredRetention: 0.85, ignoreMarks: false, dailyQuestId: null });
    expect(languageOf({ ...{ id: SPANISH, name: 'Spanisch', code: 'es-MX', base_language: 'de', new_cards_per_day: 10, desired_retention: 90, ignore_marks: null, daily_quest_id: QUEST, created_at: null } }).ignoreMarks).toBe(true);
  });

  it('findet die angelegte Sprache zu einem erkannten Namen, auch über den Code', () => {
    const languages = [language(), language({ id: ARABIC, name: 'Hocharabisch', code: 'ar' })];
    expect(languageIdFor(languages, 'Spanisch')).toBe(SPANISH);
    expect(languageIdFor(languages, 'spanisch ')).toBe(SPANISH);
    expect(languageIdFor(languages, 'Arabisch')).toBe(ARABIC);
    expect(languageIdFor(languages, 'Japanisch')).toBeNull();
    // Ohne Namen nur, wenn es genau eine Sprache gibt.
    expect(languageIdFor(languages, null)).toBeNull();
    expect(languageIdFor([language()], null)).toBe(SPANISH);
    expect(languageIdFor([], null)).toBeNull();
    // Zwei Varianten derselben Sprache: nicht eindeutig.
    expect(languageIdFor([language(), language({ id: ARABIC, name: 'Spanisch (Mexiko)', code: 'es-MX' })], 'Spanisch')).toBe(SPANISH);
    expect(languageIdFor([language({ name: 'Spanisch (Spanien)', code: 'es-ES' }), language({ id: ARABIC, name: 'Spanisch (Mexiko)', code: 'es-MX' })], 'Spanisch')).toBeNull();
  });

  it('liest die Sprache aus der Nutzlast einer Sprach-Quest', () => {
    expect(languageIdOfQuest({ lens: 'language', payload: JSON.stringify({ v: 1, languageId: SPANISH }) })).toBe(SPANISH);
    expect(languageIdOfQuest({ lens: 'general', payload: JSON.stringify({ v: 1, languageId: SPANISH }) })).toBeNull();
    expect(languageIdOfQuest({ lens: 'language', payload: '{kaputt' })).toBeNull();
    expect(languageIdOfQuest({ lens: 'language', payload: JSON.stringify({ v: 1 }) })).toBeNull();
  });

  it('legt erst die tägliche Quest an, dann die Sprache mit Verweis darauf, dann ihre Vorlage', async () => {
    const { writer, writes } = recorder();
    const settings: LanguageSettings = { name: 'Arabisch', code: 'ar', baseLanguage: 'de', newCardsPerDay: 15, desiredRetention: 90, ignoreMarks: true };
    const created = await createLanguage(writer, settings, { ...CONTEXT, newId: () => ARABIC });
    expect(writes.map(([op, table]) => `${op} ${table}`)).toEqual(['insert quests', 'insert languages', 'insert vocab_templates']);
    expect(writes[0]![3]).toMatchObject({
      title: 'Arabisch',
      lens: 'language',
      // 21:30 Uhr UTC ist in Berlin schon der 22.
      due_on: '2026-12-22',
      recurrence_rule: 'FREQ=DAILY',
      payload: { v: 1, languageId: ARABIC },
      payload_version: 1,
    });
    expect(writes[1]![2]).toBe(ARABIC);
    expect(writes[1]![3]).toMatchObject({ name: 'Arabisch', code: 'ar', new_cards_per_day: 15, desired_retention: 90, daily_quest_id: 'neu-1' });
    expect(writes[2]![3]).toMatchObject({ language_id: ARABIC, payload: templateFor('ar'), payload_version: 1 });
    expect(created).toEqual({ languageId: ARABIC, questId: 'neu-1' });
  });

  it('ändert mit dem Namen auch den Titel der täglichen Quest', async () => {
    const { writer, writes } = recorder();
    const settings: LanguageSettings = { name: 'Español', code: 'es', baseLanguage: 'de', newCardsPerDay: 5, desiredRetention: 92, ignoreMarks: false };
    await updateLanguage(writer, language(), settings);
    expect(writes).toEqual([
      ['update', 'languages', SPANISH, { name: 'Español', code: 'es', base_language: 'de', new_cards_per_day: 5, desired_retention: 92, ignore_marks: false }],
      ['update', 'quests', QUEST, { title: 'Español' }],
    ]);
    const same = recorder();
    await updateLanguage(same.writer, language(), { ...settings, name: 'Spanisch' });
    expect(same.writes.map(([op, table]) => `${op} ${table}`)).toEqual(['update languages']);
  });
});

describe('Einträge und Karten', () => {
  it('nimmt aus dem Formular nur gefüllte Felder und Tags ohne Doppelte', () => {
    const template = templateFor('es');
    expect(entryPayloadOf(template, { word: ' beber ', meaning: 'trinken', gender: '', example: 'Bebo agua.' })).toEqual({
      v: 1,
      fields: [
        { key: 'word', value: 'beber' },
        { key: 'meaning', value: 'trinken' },
        { key: 'example', value: 'Bebo agua.' },
      ],
    });
    expect(tagsOf('Essen, Verben; essen ,  ,A1')).toEqual(['Essen', 'Verben', 'A1']);
    expect(tagsOf('')).toEqual([]);
  });

  it('legt zu einem Eintrag zwei Karten an und löscht sie mit ihm', async () => {
    const { writer, writes } = recorder();
    const entryId = await addEntry(writer, SPANISH, 'tpl', { v: 1, fields: [{ key: 'word', value: 'beber' }] }, ['Verben']);
    expect(writes.map(([op, table]) => `${op} ${table}`)).toEqual(['insert vocab_entries', 'insert cards', 'insert cards']);
    expect(writes[0]![3]).toMatchObject({ language_id: SPANISH, template_id: 'tpl', payload_version: 1, tags: ['Verben'] });
    expect(writes.slice(1).map(([, , , values]) => values)).toEqual([
      { entry_id: entryId, direction: 'forward' },
      { entry_id: entryId, direction: 'reverse' },
    ]);
    const removed = recorder();
    await removeEntry(removed.writer, entryId, ['c1', 'c2']);
    expect(removed.writes.map(([op, table, id]) => `${op} ${table} ${id}`)).toEqual(['remove cards c1', 'remove cards c2', `remove vocab_entries ${entryId}`]);
  });

  it('schreibt eine Bewertung ins Lernprotokoll und als Ereignis für 2 LNG, ohne fachlichen Schlüssel', async () => {
    const { writer, writes } = recorder();
    const id = await recordReview(writer, { cardId: 'karte', rating: 3, method: 'typing', durationMs: 9_999_999 }, CONTEXT);
    expect(id).toBe('neu-1');
    expect(writes[0]).toEqual([
      'insert',
      'review_logs',
      'neu-1',
      { card_id: 'karte', rating: 3, method: 'typing', reviewed_at: CONTEXT.now, local_day: '2026-12-22', duration_ms: 3_600_000 },
    ]);
    expect(writes[1]![3]).toEqual({
      type: 'language.card_reviewed',
      occurred_at: CONTEXT.now,
      local_day: '2026-12-22',
      dedup_key: null,
      payload: { v: 1, cardId: 'karte', rating: 3, method: 'typing' },
    });
  });

  it('liest Einträge und fällt bei einer kaputten Vorlage auf die zum Code zurück', () => {
    const entry = entryOf({ id: 'e1', payload: JSON.stringify({ v: 1, fields: [{ key: 'word', value: 'كتاب' }] }), tags: '["Schule", 3]', created_at: null });
    expect([...entry.fields]).toEqual([['word', 'كتاب']]);
    expect(entry.tags).toEqual(['Schule']);
    expect(entryOf({ id: 'e2', payload: 'nichts', tags: null, created_at: null }).fields.size).toBe(0);
    expect(templateOf({ payload: '{"v":2}' }, 'ja')).toEqual(templateFor('ja'));
    expect(templateOf(undefined, 'ar')).toEqual(templateFor('ar'));
  });

  it('zeigt vorwärts das vokalisierte Wort, rückwärts die Bedeutung und prüft dann Wort und Vokalisierung', () => {
    const template = templateFor('ar');
    const fields = new Map([
      ['word', 'كتاب'],
      ['vocalized', 'كِتَاب'],
      ['transliteration', 'kitāb'],
      ['meaning', 'Buch'],
    ]);
    const forward = cardViewOf(template, fields, 'forward');
    expect(forward.front.map((face) => face.key)).toEqual(['vocalized']);
    expect(forward.front[0]!.script).toBe('target');
    expect(forward.back.map((face) => face.key)).toEqual(['word', 'transliteration', 'meaning']);
    expect(forward.answers).toEqual([]);
    const reverse = cardViewOf(template, fields, 'reverse');
    expect(reverse.front.map((face) => face.value)).toEqual(['Buch']);
    expect(reverse.answers).toEqual(['كتاب', 'كِتَاب']);
    // Ohne vokalisierte Form steht das Wort vorn.
    expect(cardViewOf(template, new Map([['word', 'كتاب'], ['meaning', 'Buch']]), 'forward').front.map((face) => face.key)).toEqual(['word']);
    expect(entrySummary(template, fields)).toEqual({ word: 'كتاب', meaning: 'Buch' });
    expect(entryMatches(fields, ['Schule'], 'buch')).toBe(true);
    expect(entryMatches(fields, ['Schule'], 'schu')).toBe(true);
    expect(entryMatches(fields, ['Schule'], 'Heft')).toBe(false);
    expect(entryMatches(fields, [], '  ')).toBe(true);
  });
});

describe('Tagespensum in Liste und Lens', () => {
  const cards: CardRow[] = [
    { id: 'k1', entry_id: 'e1', direction: 'forward', created_at: '2026-12-20T10:00:00.000Z' },
    { id: 'k2', entry_id: 'e1', direction: 'reverse', created_at: '2026-12-20T10:00:00.000Z' },
    { id: 'k3', entry_id: 'e2', direction: 'forward', created_at: '2026-12-20T10:01:00.000Z' },
    { id: 'k4', entry_id: 'e2', direction: 'reverse', created_at: '2026-12-20T10:01:00.000Z' },
    { id: 'k5', entry_id: 'e3', direction: 'forward', created_at: '2026-12-20T10:02:00.000Z' },
  ];

  it('zählt fällige und neue Karten und meldet das erreichte Tagesziel', () => {
    const fresh = planOf(language(), cards, [], { now: '2026-12-22T08:00:00.000Z', timeZone: 'Europe/Berlin' });
    expect(fresh).toMatchObject({ dueCount: 0, newCount: 2, goalReached: false });
    expect(fresh.queue).toEqual(['k1', 'k3']);
    expect(dayLabel(fresh, cards.length)).toBe('0 fällig · 2 neu');
    expect(dayLabel(fresh, 0)).toBe('Noch keine Karten');

    // Zwei neue Karten zweimal „Gut“: beide verlassen die Lernschritte, das Pensum ist geschafft.
    const reviews: ReviewRow[] = [
      { id: 'r1', card_id: 'k1', rating: 3, method: 'flashcard', reviewed_at: '2026-12-22T08:01:00.000Z' },
      { id: 'r2', card_id: 'k3', rating: 3, method: 'flashcard', reviewed_at: '2026-12-22T08:02:00.000Z' },
      { id: 'r3', card_id: 'k1', rating: 3, method: 'flashcard', reviewed_at: '2026-12-22T08:15:00.000Z' },
      { id: 'r4', card_id: 'k3', rating: 3, method: 'typing', reviewed_at: '2026-12-22T08:16:00.000Z' },
    ];
    const done = planOf(language(), cards, reviews, { now: '2026-12-22T08:17:00.000Z', timeZone: 'Europe/Berlin' });
    expect(done).toMatchObject({ dueCount: 0, newCount: 0, reviewedToday: 4, goalReached: true });
    expect(dayLabel(done, cards.length)).toBe('Tagesziel erreicht');
    // Die Bonusrunde bringt den letzten Eintrag; seine Geschwister warten bis morgen.
    expect(planOf(language(), cards, reviews, { now: '2026-12-22T08:17:00.000Z', timeZone: 'Europe/Berlin', bonusNew: 5 }).queue).toEqual(['k5']);
    // Unbekannte Bewertungen und Richtungen fallen weg.
    const odd = planOf(language(), [...cards, { id: 'k9', entry_id: 'e9', direction: 'sideways', created_at: null }], [
      ...reviews,
      { id: 'r9', card_id: 'k5', rating: 7, method: 'flashcard', reviewed_at: '2026-12-22T08:00:00.000Z' },
    ], { now: '2026-12-22T08:17:00.000Z', timeZone: 'Europe/Berlin' });
    expect(odd.goalReached).toBe(true);
  });

  it('liest Zeitpunkte, wie PowerSync sie vom Server liefert', () => {
    expect(instantOf('2026-12-22 08:01:00.123456Z')).toBe('2026-12-22T08:01:00.123Z');
    expect(instantOf('2026-12-22T08:01:00.123456+00:00')).toBe('2026-12-22T08:01:00.123+00:00');
    expect(instantOf('2026-12-22 09:01:00+01')).toBe('2026-12-22T09:01:00+01:00');
    expect(instantOf('2026-12-22 09:01:00+0100')).toBe('2026-12-22T09:01:00+01:00');
    expect(instantOf('2026-12-22 08:01:00')).toBe('2026-12-22T08:01:00Z');
    expect(instantOf('gestern')).toBeNull();
    expect(instantOf(null)).toBeNull();
    // Mit solchen Zeitpunkten zählt die Bewertung, statt den Plan zu verhindern.
    const review = reviewOf({ id: 'r1', card_id: 'k1', rating: 3, method: 'flashcard', reviewed_at: '2026-12-22 08:01:00.123456Z' });
    expect(review?.reviewedAt).toBe('2026-12-22T08:01:00.123Z');
    const plan = planOf(language(), cards.map((card) => ({ ...card, created_at: '2026-12-20 10:00:00.5+00' })), [
      { id: 'r1', card_id: 'k1', rating: 3, method: 'flashcard', reviewed_at: '2026-12-22 08:01:00.123456Z' },
    ], { now: '2026-12-22T08:02:00.000Z', timeZone: 'Europe/Berlin' });
    expect(plan.reviewedToday).toBe(1);
  });

  it('hakt die tägliche Quest nur ab, solange sie heute oder früher fällig und offen ist', () => {
    expect(dailyQuestOpen({ status: 'open', due_on: '2026-12-22' }, '2026-12-22')).toBe(true);
    expect(dailyQuestOpen({ status: 'open', due_on: '2026-12-20' }, '2026-12-22')).toBe(true);
    expect(dailyQuestOpen({ status: 'open', due_on: '2026-12-23' }, '2026-12-22')).toBe(false);
    expect(dailyQuestOpen({ status: 'archived', due_on: '2026-12-22' }, '2026-12-22')).toBe(false);
    expect(dailyQuestOpen({ status: 'open', due_on: null }, '2026-12-22')).toBe(false);
  });

  it('beschriftet Abstände kurz auf Deutsch', () => {
    const from = '2026-12-22T08:00:00.000Z';
    const after = (ms: number) => new Date(Date.parse(from) + ms).toISOString();
    expect(intervalLabel(from, after(20_000))).toBe('in 1 Min.');
    expect(intervalLabel(from, after(10 * 60_000))).toBe('in 10 Min.');
    expect(intervalLabel(from, after(3 * 3_600_000))).toBe('in 3 Std.');
    expect(intervalLabel(from, after(86_400_000))).toBe('in 1 Tag');
    expect(intervalLabel(from, after(12 * 86_400_000))).toBe('in 12 Tagen');
    expect(intervalLabel(from, after(95 * 86_400_000))).toBe('in 3 Monaten');
    expect(intervalLabel(from, after(500 * 86_400_000))).toBe('in 1,4 Jahren');
  });

  it('zeigt die Zeile einer Sprach-Quest in Liste und Board', () => {
    expect(itemsLabel('language', { quest_id: QUEST, total: 0, done: 0, label: '18 fällig · 5 neu' })).toBe('18 fällig · 5 neu');
    expect(itemsLabel('language', { quest_id: QUEST, total: 0, done: 0 })).toBeNull();
  });

  it('legt in der Befehlspalette mit angelegter Sprache eine Sprach-Quest an, sonst eine allgemeine', () => {
    const detect = (input: string) => captureQuest(input, { today: '2026-12-22', vocabulary: {} });
    const known = paletteEntries('Spanisch Vokabeln wiederholen', [], detect, { languageIdFor: (name) => languageIdFor([language()], name) });
    expect(known[0]).toMatchObject({ kind: 'create', lens: 'language', pendingLens: null });
    const unknown = paletteEntries('Japanisch Vokabeln wiederholen', [], detect, { languageIdFor: (name) => languageIdFor([language()], name) });
    expect(unknown[0]).toMatchObject({ kind: 'create', lens: 'general', pendingLens: 'language' });
  });
});
