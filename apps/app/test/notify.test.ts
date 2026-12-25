import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFY_SETTINGS,
  MAX_REMINDERS,
  atOfReminderId,
  clockOf,
  nextReminderLine,
  notifySettingsOf,
  planReminders,
  reminderId,
  weeklyReview,
  type ReminderQuest,
} from '../src/notify/plan';

const ZONE = 'Europe/Berlin';
/** Freitag, 25. Dezember 2026, 10 Uhr in Berlin. */
const NOW = new Date('2026-12-25T09:00:00Z');

function quest(id: string, dueAt: string | null, extra: Partial<ReminderQuest> = {}): ReminderQuest {
  return { id, title: `Quest ${id}`, status: 'open', due_at: dueAt, ...extra };
}

describe('Schalter je Gerät', () => {
  it('beginnt mit beiden an und nimmt gespeicherte Werte, Unlesbares als Standard', () => {
    expect(DEFAULT_NOTIFY_SETTINGS).toEqual({ reminders: true, weekly: true, timer: true });
    expect(notifySettingsOf(null)).toEqual(DEFAULT_NOTIFY_SETTINGS);
    expect(notifySettingsOf('{"reminders":false}')).toEqual({ reminders: false, weekly: true, timer: true });
    expect(notifySettingsOf('{"weekly":false,"reminders":"ja"}')).toEqual({ reminders: true, weekly: false, timer: true });
    // Schalter aus der Zeit vor dem Timer (Teil 7a) gelten weiter; der Timer ist dann an.
    expect(notifySettingsOf('{"reminders":true,"weekly":true}')).toEqual(DEFAULT_NOTIFY_SETTINGS);
    expect(notifySettingsOf('{"timer":false}')).toEqual({ reminders: true, weekly: true, timer: false });
    expect(notifySettingsOf('kaputt')).toEqual(DEFAULT_NOTIFY_SETTINGS);
  });
});

describe('Erinnerungen an Quests', () => {
  it('kommt zur Uhrzeit einer offenen Quest, die früheste zuerst, und liest Zeitstempel von PowerSync', () => {
    const plan = planReminders(
      [quest('b', '2026-12-26 08:30:00+00'), quest('a', '2026-12-25T13:00:00.000Z'), quest('c', null)],
      DEFAULT_NOTIFY_SETTINGS,
      NOW,
      ZONE,
    );
    expect(plan).toEqual([
      { id: reminderId('a', '2026-12-25T13:00:00.000Z'), questId: 'a', title: 'Quest a', body: 'Jetzt fällig.', at: '2026-12-25T13:00:00.000Z' },
      { id: reminderId('b', '2026-12-26T08:30:00.000Z'), questId: 'b', title: 'Quest b', body: 'Jetzt fällig.', at: '2026-12-26T08:30:00.000Z' },
    ]);
  });

  it('rückt Zeitpunkte in der Ruhezeit auf 7 Uhr und nennt die eigentliche Uhrzeit', () => {
    const plan = planReminders(
      [quest('spät', '2026-12-25T22:30:00Z'), quest('früh', '2026-12-27T04:15:00Z'), quest('grenze', '2026-12-26T06:00:00Z')],
      DEFAULT_NOTIFY_SETTINGS,
      NOW,
      ZONE,
    );
    expect(plan.map((entry) => [entry.questId, entry.at, entry.body])).toEqual([
      // Gleicher Zeitpunkt: nach Kennung, auf jedem Gerät gleich.
      ['grenze', '2026-12-26T06:00:00.000Z', 'Jetzt fällig.'],
      ['spät', '2026-12-26T06:00:00.000Z', 'War um 23:30 fällig.'],
      ['früh', '2026-12-27T06:00:00.000Z', 'War um 05:15 fällig.'],
    ]);
  });

  it('übergeht Vergangenes, Erledigtes, Archiviertes und alles nach 14 Tagen', () => {
    const plan = planReminders(
      [
        quest('vorbei', '2026-12-25T08:59:00Z'),
        quest('fertig', '2026-12-25T15:00:00Z', { status: 'done' }),
        quest('archiv', '2026-12-25T15:00:00Z', { status: 'archived' }),
        quest('aktiv', '2026-12-25T15:00:00Z', { status: 'active' }),
        quest('fern', '2027-01-08T09:00:01Z'),
        quest('rand', '2027-01-08T09:00:00Z'),
      ],
      DEFAULT_NOTIFY_SETTINGS,
      NOW,
      ZONE,
    );
    expect(plan.map((entry) => entry.questId)).toEqual(['aktiv', 'rand']);
  });

  it('plant höchstens 50 und nichts, wenn der Schalter aus ist oder die Zone unbekannt', () => {
    const many = Array.from({ length: 60 }, (_, index) => quest(`q${String(index).padStart(2, '0')}`, new Date(NOW.getTime() + (index + 1) * 3_600_000 * 2).toISOString()));
    expect(planReminders(many, DEFAULT_NOTIFY_SETTINGS, NOW, ZONE)).toHaveLength(MAX_REMINDERS);
    expect(planReminders(many, { ...DEFAULT_NOTIFY_SETTINGS, reminders: false }, NOW, ZONE)).toEqual([]);
    expect(planReminders(many, DEFAULT_NOTIFY_SETTINGS, NOW, 'Mond/Basis')).toEqual([]);
  });

  it('trägt den Zeitpunkt in der Kennung, damit das Profil ihn aus dem System liest', () => {
    const id = reminderId('q1', '2026-12-25T13:00:00.000Z');
    expect(atOfReminderId(id)).toBe('2026-12-25T13:00:00.000Z');
    expect([atOfReminderId('weekly-review'), atOfReminderId('quest:q1:kaputt')]).toEqual([null, null]);
  });
});

describe('Wochenreview und Texte', () => {
  it('kommt sonntags um 18 Uhr, ohne Zahlen, und fällt mit dem Schalter weg', () => {
    expect(weeklyReview(DEFAULT_NOTIFY_SETTINGS)).toEqual({
      id: 'weekly-review',
      weekday: 1,
      hour: 18,
      minute: 0,
      title: 'Deine Woche',
      body: 'Schau in Progress, wie sie lief.',
    });
    expect(weeklyReview({ ...DEFAULT_NOTIFY_SETTINGS, weekly: false })).toBeNull();
  });

  it('nennt die nächste Erinnerung mit Tag und Uhrzeit in der Zone', () => {
    expect(clockOf('2026-12-25T13:05:00Z', ZONE)).toBe('14:05');
    expect(nextReminderLine({ title: 'Lesen', at: '2026-12-25T13:05:00Z' }, NOW, ZONE)).toBe('Nächste Erinnerung: „Lesen“, heute 14:05');
    expect(nextReminderLine({ title: 'Lesen', at: '2026-12-26T08:00:00Z' }, NOW, ZONE)).toBe('Nächste Erinnerung: „Lesen“, morgen 09:00');
    expect(nextReminderLine({ title: 'Lesen', at: '2026-12-31T08:00:00Z' }, NOW, ZONE)).toBe('Nächste Erinnerung: „Lesen“, am 31.12. 09:00');
    expect(nextReminderLine(null, NOW, ZONE)).toBe('Keine Erinnerung geplant.');
  });
});
