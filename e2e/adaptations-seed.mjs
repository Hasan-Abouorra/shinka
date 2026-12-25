/**
 * Daten für den Browser-Test der Anpassungen (ADR 0033), hochgeladen wie von einem dritten Gerät. Wann eine
 * Quest angelegt wurde, steht in ihrer UUIDv7; alle Zeitpunkte liegen um 12 Uhr UTC, damit der Tag in jeder
 * Zone zwischen UTC−11 und UTC+11 derselbe ist.
 */
import { addDays, uuidV7 } from './explore-seed.mjs';

const noonOf = (day) => Date.parse(`${day}T12:00:00Z`);
const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const WEEKDAY_PLURAL = { MO: 'montags', TU: 'dienstags', WE: 'mittwochs', TH: 'donnerstags', FR: 'freitags', SA: 'samstags', SU: 'sonntags' };

/** Montag = 0 … Sonntag = 6, wie in der App. */
export const weekdayOf = (day) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Wochentag einer Regel und wie ihn die Details zeigen. */
export function weekly(day) {
  const code = WEEKDAYS[weekdayOf(day)];
  return { rule: `FREQ=WEEKLY;BYDAY=${code}`, label: WEEKDAY_PLURAL[code] };
}

function writer(deviceId) {
  let counter = 0;
  const now = Date.now();
  return (table, data, id = uuidV7(now + counter + 1)) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id, data: { ...data, field_versions: { '*': stamp } } };
  };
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

/**
 * Dieselbe allgemeine Quest, angelegt vor `offsets` Tagen; nur die jüngste ist offen. Sie steht zuletzt, damit
 * ein Test an ihr erkennt, dass alles davor angekommen ist: PowerSync übernimmt nur ganze Prüfpunkte.
 */
export function pattern(today, deviceId, title, offsets) {
  const lww = writer(deviceId);
  const rows = offsets.map((offset, index) =>
    lww(
      'quests',
      { title, lens: 'general', status: index === offsets.length - 1 ? 'open' : 'done', priority: 0, tags: [], payload: { v: 1 }, payload_version: 1 },
      uuidV7(noonOf(addDays(today, -offset)) + index),
    ),
  );
  return { rows, open: rows.at(-1).id };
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
 * Japanisch mit sechs neuen Karten am Tag: in den sieben Tagen bis gestern an fünf Tagen geübt, das Tagesziel
 * einmal erreicht. Dazu „Mobility“, angelegt vor 15, 8 und einem Tag. Die offene Mobility-Quest kommt zuletzt.
 */
export function adaptationSeed(today, deviceId) {
  const lww = writer(deviceId);
  const languageId = uuidV7(Date.now() - 1);
  const daily = lww('quests', {
    title: 'Japanisch',
    lens: 'language',
    status: 'open',
    priority: 0,
    tags: [],
    payload: { v: 1, languageId },
    payload_version: 1,
    recurrence_rule: 'FREQ=DAILY',
    due_on: today,
  });
  const template = lww('vocab_templates', { language_id: languageId, payload: TEMPLATE, payload_version: 1 });
  const language = lww(
    'languages',
    { name: 'Japanisch', code: 'ja', base_language: 'de', new_cards_per_day: 6, desired_retention: 90, ignore_marks: false, daily_quest_id: daily.id },
    languageId,
  );
  const entry = (word, meaning) =>
    lww('vocab_entries', {
      language_id: languageId,
      template_id: template.id,
      payload: { v: 1, fields: [{ key: 'word', value: word }, { key: 'meaning', value: meaning }] },
      payload_version: 1,
      tags: [],
    });
  const water = entry('水', 'Wasser');
  const fire = entry('火', 'Feuer');
  const cards = [lww('cards', { entry_id: water.id, direction: 'forward' }), lww('cards', { entry_id: fire.id, direction: 'forward' })];
  const day = (offset) => addDays(today, offset);
  const events = [
    ...[-7, -6, -5, -4, -3].map((offset, index) =>
      event('language.card_reviewed', day(offset), { cardId: cards[index % 2].id, rating: 3, method: 'flashcard' }),
    ),
    event('quest.completed', day(-5), { questId: daily.id, occurrence: day(-5), stat: 'LNG', effortMinutes: 0 }, `quest.completed:${daily.id}:${day(-5)}`),
  ];
  const mobility = pattern(today, deviceId, 'Mobility', [15, 8, 1]);
  return {
    operations: [daily, language, template, water, fire, ...cards, ...events, ...mobility.rows],
    ids: { languageId, daily: daily.id, mobility: mobility.open },
  };
}
