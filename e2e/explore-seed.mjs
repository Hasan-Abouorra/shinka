/**
 * Daten für den Browser-Test von Explore (ADR 0032), hochgeladen wie von einem dritten Gerät: zwei
 * Wissens-Quests mit Teilfragen, Quellen und Erkenntnissen, eine Sprache mit Einträgen und Karten, eine
 * Dev-Quest mit Schritten und Fokus-Sessions, eine Fitness-Quest und eine allgemeine Quest. Ereignisse liegen
 * auf Tagen relativ zu heute, damit Themen, aktive Tage und Reihenfolge feststehen.
 */
import { randomBytes } from 'node:crypto';
import { API_URL } from './harness.mjs';

const DAY_MS = 86_400_000;
const utcOf = (day) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day, days) => new Date(utcOf(day) + days * DAY_MS).toISOString().slice(0, 10);
const noonOf = (day) => utcOf(day) + 12 * 3_600_000;

/** UUIDv7 für eine Zeile, die ein drittes Gerät hochlädt; `ms` ist der Zeitpunkt des Anlegens auf dem Gerät. */
export function uuidV7(ms = Date.now()) {
  const bytes = randomBytes(16);
  for (let index = 0; index < 6; index += 1) {
    bytes[index] = Number((BigInt(ms) >> BigInt(8 * (5 - index))) & 0xffn);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Lädt Zeilen mit Sitzung und Geräte-ID eines Geräts hoch und verlangt, dass alle angenommen sind. */
export async function upload(device, operations) {
  const { session, deviceId } = await device.session();
  const response = await fetch(`${API_URL}/v1/sync/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${session.accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId, operations }),
  });
  if (!response.ok) {
    throw new Error(`Upload: ${response.status}`);
  }
  const results = (await response.json()).results;
  if (results.length !== operations.length || results.some((result) => result.status !== 'APPLIED')) {
    throw new Error(`Upload nicht angenommen: ${JSON.stringify(results.filter((result) => result.status !== 'APPLIED'))}`);
  }
}

function event(type, day, payload, dedupKey = null) {
  const at = noonOf(day);
  return {
    op: 'PUT',
    table: 'events',
    id: uuidV7(at),
    data: { type, occurred_at: new Date(at).toISOString(), local_day: day, dedup_key: dedupKey, payload: { v: 1, ...payload } },
  };
}

const TEMPLATE = {
  v: 1,
  fields: [
    { key: 'word', label: 'Wort', required: true, script: 'target' },
    { key: 'meaning', label: 'Bedeutung', required: true, script: 'base' },
  ],
  forward: { front: ['word'], back: ['meaning'] },
  reverse: { front: ['meaning'], back: ['word'] },
  answers: ['word'],
};

/**
 * Zeilen in zwei Paketen: `rows` zuerst, `later` danach, damit die Quelle „Weimar 1918 bis 1933“ als zuletzt
 * geänderte gilt („liest du“). Dazu die Ereignisse und die IDs, die der Test braucht.
 */
export function exploreSeed(today, deviceId) {
  let counter = 0;
  const now = Date.now();
  // IDs steigen in der Reihenfolge des Anlegens, wie auf einem echten Gerät; davon hängt die erste Schreibweise ab.
  const lww = (table, data, id = uuidV7(now + counter + 1)) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id, data: { ...data, field_versions: { '*': stamp } } };
  };
  const quest = (title, lens, payload, extra = {}) =>
    lww('quests', { title, lens, status: 'open', priority: 0, tags: [], payload, payload_version: 1, ...extra });
  const item = (questId, kind, position, payload, version, done = false) =>
    lww('quest_items', { quest_id: questId, kind, position, done, payload, payload_version: version });

  const weimar = quest('Weimarer Republik verstehen', 'knowledge', { v: 1, researchQuestion: 'Warum scheiterte die Weimarer Republik?' });
  const grundgesetz = quest('Grundgesetz lesen', 'knowledge', { v: 1, researchQuestion: 'Was lernte das Grundgesetz aus Weimar?' }, { status: 'done' });
  const sync = quest('Sync-Engine bauen', 'dev', { v: 1, branch: 'feature/sync' });
  const training = quest('Bankdrücken', 'fitness', { v: 1 });
  const chore = quest('Zimmer aufräumen', 'general', { v: 1 });
  const languageId = uuidV7(now - 1);
  const spanish = quest('Spanisch', 'language', { v: 1, languageId }, { recurrence_rule: 'FREQ=DAILY', due_on: today });
  const template = lww('vocab_templates', { language_id: languageId, payload: TEMPLATE, payload_version: 1 });
  const language = lww(
    'languages',
    { name: 'Spanisch', code: 'es', base_language: 'de', new_cards_per_day: 2, desired_retention: 90, ignore_marks: false, daily_quest_id: spanish.id },
    languageId,
  );
  const entry = (word, meaning, tags) =>
    lww('vocab_entries', {
      language_id: languageId,
      template_id: template.id,
      payload: { v: 1, fields: [{ key: 'word', value: word }, { key: 'meaning', value: meaning }] },
      payload_version: 1,
      tags,
    });
  const constitution = entry('la constitución', 'die Verfassung', ['Verfassung']);
  const vote = entry('el voto', 'die Stimme', []);
  const card1 = lww('cards', { entry_id: constitution.id, direction: 'forward' });
  const card2 = lww('cards', { entry_id: vote.id, direction: 'forward' });

  const note = (questId, body, tags) => lww('notes', { quest_id: questId, body, tags });
  const n1 = note(weimar.id, 'Artikel 48 erlaubte Notverordnungen.', ['Verfassung', 'Weimar']);
  const n2 = note(weimar.id, 'Die Republik hatte keine Sperrklausel.', ['verfassung']);
  const n3 = note(grundgesetz.id, 'Artikel 67 verlangt ein konstruktives Misstrauensvotum.', ['Verfassung']);

  const steps = [
    item(sync.id, 'step', 0, { v: 1, title: 'Schema anlegen' }, 1, true),
    item(sync.id, 'step', 1, { v: 1, title: 'Konflikte pro Feld' }, 1),
    item(sync.id, 'step', 2, { v: 1, title: 'Offline-Test' }, 1),
  ];
  const rows = [
    weimar,
    grundgesetz,
    sync,
    training,
    chore,
    spanish,
    language,
    template,
    constitution,
    vote,
    card1,
    card2,
    n1,
    n2,
    n3,
    item(weimar.id, 'subquestion', 0, { v: 2, text: 'Wie entstand die Verfassung?' }, 2, true),
    item(weimar.id, 'subquestion', 1, { v: 2, text: 'Was regelte Artikel 48?' }, 2),
    item(weimar.id, 'subquestion', 2, { v: 2, text: 'Warum scheiterte die Republik?' }, 2),
    item(weimar.id, 'source', 1, { v: 2, title: 'Die überforderte Republik', sourceType: 'book', pagesTotal: 100, pagesRead: 10 }, 2),
    item(weimar.id, 'source', 2, { v: 2, title: 'Gemerkter Aufsatz', sourceType: 'article' }, 2),
    item(grundgesetz.id, 'source', 0, { v: 2, title: 'Grundgesetz-Kommentar', sourceType: 'book', percentRead: 100 }, 2),
    ...steps,
  ];
  const later = [
    item(weimar.id, 'source', 0, { v: 2, title: 'Weimar 1918 bis 1933', author: 'Heinrich August Winkler', sourceType: 'book', pagesTotal: 200, pagesRead: 80 }, 2),
  ];
  const day = (offset) => addDays(today, offset);
  // Der Server bildet den fachlichen Schlüssel nach und lehnt ein Ereignis mit anderem Schlüssel ab.
  const setId = uuidV7();
  const events = [
    event('language.card_reviewed', day(-2), { cardId: card1.id, rating: 3, method: 'flashcard' }),
    event('language.card_reviewed', day(-1), { cardId: card2.id, rating: 3, method: 'flashcard' }),
    event('language.card_reviewed', day(0), { cardId: card1.id, rating: 4, method: 'typing' }),
    event('knowledge.insight_captured', day(-3), { questId: weimar.id, noteId: n1.id }, `knowledge.insight_captured:${n1.id}`),
    event('knowledge.insight_captured', day(-1), { questId: weimar.id, noteId: n2.id }, `knowledge.insight_captured:${n2.id}`),
    event('knowledge.insight_captured', day(-6), { questId: grundgesetz.id, noteId: n3.id }, `knowledge.insight_captured:${n3.id}`),
    event('dev.step_completed', day(-4), { questId: sync.id, itemId: steps[0].id }, `dev.step_completed:${steps[0].id}`),
    event('focus.session_completed', day(-4), { questId: sync.id, minutes: 50 }),
    event('focus.session_completed', day(-2), { questId: sync.id, minutes: 25 }),
    event('fitness.set_logged', day(-5), { questId: training.id, itemId: setId, reps: 5, weightKg: 60 }, `fitness.set_logged:${setId}`),
    event('quest.completed', day(-1), { questId: chore.id, occurrence: 'once', stat: 'GRW', effortMinutes: 0 }, `quest.completed:${chore.id}:once`),
  ];
  return {
    rows,
    later,
    events,
    ids: { weimar: weimar.id, grundgesetz: grundgesetz.id, sync: sync.id, training: training.id, chore: chore.id, spanish: spanish.id, languageId, n1: n1.id, constitution: constitution.id },
    sources: { reading: later[0].id, started: rows.find((row) => row.data.payload?.title === 'Die überforderte Republik').id, unread: rows.find((row) => row.data.payload?.title === 'Gemerkter Aufsatz').id, finished: rows.find((row) => row.data.payload?.title === 'Grundgesetz-Kommentar').id },
  };
}
