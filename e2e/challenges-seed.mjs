/**
 * Daten für den Browser-Test der Herausforderungen (ADR 0034), hochgeladen wie von einem dritten Gerät: je ein
 * Thema in Development, Fitness, Languages und Knowledge, mit Ereignissen auf Tagen relativ zu heute.
 */
import { addDays, uuidV7 } from './explore-seed.mjs';

const noonOf = (day) => Date.parse(`${day}T12:00:00Z`);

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

const WORDS = [
  ['水', 'Wasser'],
  ['火', 'Feuer'],
  ['山', 'Berg'],
  ['川', 'Fluss'],
  ['木', 'Baum'],
];

/** „am 22.12.“ wie in der App, im Vorjahr mit Jahr. */
export function dayLabel(day, today) {
  const [year, month, date] = day.split('-');
  return `am ${date}.${month}.${year === today.slice(0, 4) ? '' : year}`;
}

export function challengeSeed(today, deviceId) {
  let counter = 0;
  const now = Date.now();
  const lww = (table, data, id = uuidV7(now + counter + 1)) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id, data: { ...data, field_versions: { '*': stamp } } };
  };
  const quest = (title, lens, payload, extra = {}) =>
    lww('quests', { title, lens, status: 'open', priority: 0, tags: [], payload, payload_version: 1, ...extra });
  const sync = quest('Sync-Engine bauen', 'dev', { v: 1, branch: 'feature/sync' });
  const squat = quest('Kniebeugen', 'fitness', { v: 1 });
  const weimar = quest('Weimarer Republik verstehen', 'knowledge', { v: 1, researchQuestion: 'Warum scheiterte die Weimarer Republik?' });
  const languageId = uuidV7(now - 1);
  const daily = quest('Japanisch', 'language', { v: 1, languageId }, { recurrence_rule: 'FREQ=DAILY', due_on: today });
  const language = lww(
    'languages',
    { name: 'Japanisch', code: 'ja', base_language: 'de', new_cards_per_day: 5, desired_retention: 90, ignore_marks: false, daily_quest_id: daily.id },
    languageId,
  );
  const template = lww('vocab_templates', { language_id: languageId, payload: TEMPLATE, payload_version: 1 });
  const entries = WORDS.map(([word, meaning]) =>
    lww('vocab_entries', {
      language_id: languageId,
      template_id: template.id,
      payload: { v: 1, fields: [{ key: 'word', value: word }, { key: 'meaning', value: meaning }] },
      payload_version: 1,
      tags: [],
    }),
  );
  const cards = entries.map((entry) => lww('cards', { entry_id: entry.id, direction: 'forward' }));
  const note = lww('notes', { quest_id: weimar.id, body: 'Artikel 48 erlaubte Notverordnungen.', tags: [] });
  // Ein Satz hat seinen eigenen Eintrag; die API verlangt den fachlichen Schlüssel mit dessen ID.
  const setId = uuidV7();
  const day = (offset) => addDays(today, offset);
  const events = [
    event('focus.session_completed', day(-1), { questId: sync.id, minutes: 25 }),
    event('fitness.set_logged', day(-3), { questId: squat.id, itemId: setId, reps: 5, weightKg: 60 }, `fitness.set_logged:${setId}`),
    event('knowledge.insight_captured', day(-2), { questId: weimar.id, noteId: note.id }, `knowledge.insight_captured:${note.id}`),
  ];
  const expected = {
    [`challenge.focus-${sync.id}`]: { title: '25 Minuten Fokus auf „Sync-Engine bauen“', reason: 'Zuletzt gestern im Fokus.' },
    [`challenge.extra_set-${squat.id}`]: {
      title: 'Bei „Kniebeugen“ einen Satz mehr als beim letzten Mal',
      reason: `Zuletzt ${dayLabel(day(-3), today)} trainiert.`,
    },
    [`challenge.listening-${daily.id}`]: { title: '5 Karten Japanisch per Hören üben', reason: 'In den letzten zwei Wochen nichts per Hören geübt.' },
    [`challenge.insight-${weimar.id}`]: {
      title: 'Eine Erkenntnis zu „Weimarer Republik verstehen“ festhalten',
      reason: `Zuletzt ${dayLabel(day(-2), today)} eine Erkenntnis festgehalten.`,
    },
  };
  return {
    // Die Erkenntnis zuletzt: Zeigt der Stern von Weimar einen aktiven Tag, ist alles davor angekommen.
    operations: [sync, squat, weimar, daily, language, template, ...entries, ...cards, note, ...events],
    ids: { daily: daily.id, weimar: weimar.id },
    expected,
  };
}
