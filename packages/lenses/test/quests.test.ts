import { describe, expect, it } from 'vitest';
import { captureQuest, completeQuest, isBoardStatus, moveQuest, plannedMinutesOf, questDraft, type CompletableQuest } from '../src';

const today = { today: '2026-12-08' };
const draftOf = (input: string, lens?: Parameters<typeof captureQuest>[1]['lens']) =>
  questDraft(captureQuest(input, { ...today, ...(lens === undefined ? {} : { lens }) }));

describe('questDraft', () => {
  // Bis Schritt 5 entstanden hier vier Satz-Zeilen; seit ADR 0022 ist es eine Übung mit vier Sätzen.
  it('legt für Sätze mit Gewicht eine Übung des Plans an', () => {
    const draft = draftOf('Bankdrücken 4x8 mit 80 kg morgen');
    expect(draft).toMatchObject({ lens: 'fitness', title: 'Bankdrücken', due: { day: '2026-12-09', time: null }, valid: true });
    expect(draft.items).toEqual([{ kind: 'exercise', payload: { v: 1, name: 'Bankdrücken', sets: 4, reps: 8, weightKg: 80 } }]);
  });

  it('plant Übungen mit Körpergewicht ohne Gewicht', () => {
    expect(draftOf('Klimmzüge 3 Sätze à 8').items).toEqual([
      { kind: 'exercise', payload: { v: 1, name: 'Klimmzüge', sets: 3, reps: 8, weightKg: null } },
    ]);
  });

  it('übernimmt die geplante Dauer in die Nutzlast', () => {
    expect(draftOf('Push Day 60 min').payload).toEqual({ v: 1, plannedDurationMinutes: 60 });
    expect(draftOf('Meditation 10 min täglich')).toMatchObject({
      lens: 'ritual',
      recurrence: 'FREQ=DAILY',
      payload: { v: 1, practice: 'meditation', plannedMinutes: 10 },
    });
  });

  it('speichert eine Sprach-Quest bis Schritt 6 als allgemeine', () => {
    expect(draftOf('20 Kanji wiederholen')).toMatchObject({ lens: 'general', pendingLens: 'language', payload: { v: 1 }, valid: true });
    expect(draftOf('Steuererklärung', 'language')).toMatchObject({ lens: 'general', pendingLens: 'language' });
  });

  it('nimmt den Titel als Forschungsfrage einer Wissens-Quest', () => {
    expect(draftOf('Winkler Kapitel 6 lesen').payload).toEqual({ v: 1, researchQuestion: 'Winkler Kapitel 6 lesen' });
  });

  it('übernimmt Priorität, Termin und Wiederholung', () => {
    expect(draftOf('Bug: Token-Refresh offline !!')).toMatchObject({ lens: 'dev', priority: 2, payload: { v: 1 } });
    expect(draftOf('Journaling jeden Sonntag 20 Uhr')).toMatchObject({
      due: { day: '2026-12-13', time: '20:00' },
      recurrence: 'FREQ=WEEKLY;BYDAY=SU',
      payload: { v: 1, practice: 'journaling' },
    });
  });

  it('nimmt einen geänderten Titel und kürzt ihn auf 200 Zeichen', () => {
    const result = captureQuest('Steuererklärung abgeben', today);
    expect(questDraft(result, '  Steuer 2026  ').title).toBe('Steuer 2026');
    expect(Array.from(questDraft(result, 'あ'.repeat(250)).title)).toHaveLength(200);
  });

  it('ist ohne Titel nicht gültig', () => {
    expect(draftOf('!!').valid).toBe(false);
    expect(draftOf('Winkler Kapitel 6 lesen', 'knowledge').valid).toBe(true);
    expect(questDraft(captureQuest('Winkler lesen', today), ' ').valid).toBe(false);
  });

  it('plant höchstens 20 Sätze', () => {
    expect(draftOf('Liegestütze 50x10').items).toEqual([
      { kind: 'exercise', payload: { v: 1, name: 'Liegestütze', sets: 20, reps: 10, weightKg: null } },
    ]);
  });
});

const quest = (overrides: Partial<CompletableQuest> = {}): CompletableQuest => ({
  id: '0193d0b0-0000-7000-8000-000000000001',
  lens: 'general',
  payload: { v: 1 },
  recurrence_rule: null,
  due_on: null,
  due_at: null,
  due_tz: null,
  ...overrides,
});
const berlin = (now: string) => ({ now, timeZone: 'Europe/Berlin' });

describe('completeQuest', () => {
  it('erledigt eine einmalige Quest', () => {
    const completion = completeQuest(quest({ lens: 'dev' }), berlin('2026-12-19T09:00:00.000Z'));
    expect(completion.changes).toEqual({ status: 'done' });
    expect(completion.event).toEqual({
      type: 'quest.completed',
      occurredAt: '2026-12-19T09:00:00.000Z',
      localDay: '2026-12-19',
      dedupKey: 'quest.completed:0193d0b0-0000-7000-8000-000000000001:once',
      payload: { v: 1, questId: '0193d0b0-0000-7000-8000-000000000001', occurrence: 'once', stat: 'DEV', effortMinutes: 0 },
    });
  });

  it('nimmt die geplante Dauer als Aufwand', () => {
    const completion = completeQuest(quest({ lens: 'fitness', payload: { v: 1, plannedDurationMinutes: 60 } }), berlin('2026-12-19T09:00:00.000Z'));
    expect(completion.event.payload).toMatchObject({ stat: 'FIT', effortMinutes: 60 });
    expect(plannedMinutesOf('ritual', { v: 1, practice: 'meditation', plannedMinutes: 10 })).toBe(10);
    expect(plannedMinutesOf('dev', { v: 1 })).toBe(0);
    expect(plannedMinutesOf('fitness', 'kaputt')).toBe(0);
  });

  it('allgemeine und unbekannte Lenses zahlen auf keine Stat ein', () => {
    expect(completeQuest(quest(), berlin('2026-12-19T09:00:00.000Z')).event.payload.stat).toBeNull();
    expect(completeQuest(quest({ lens: 'constructor' }), berlin('2026-12-19T09:00:00.000Z')).event.payload.stat).toBeNull();
  });

  it('nimmt den Tag in der Zone des Profils', () => {
    // 23:30 UTC ist in Berlin schon der nächste Tag.
    expect(completeQuest(quest(), berlin('2026-12-19T23:30:00.000Z')).event.localDay).toBe('2026-12-20');
  });

  it('schiebt eine tägliche Quest auf morgen und zählt den erledigten Termin', () => {
    const completion = completeQuest(
      quest({ recurrence_rule: 'FREQ=DAILY', due_on: '2026-12-19' }),
      berlin('2026-12-19T09:00:00.000Z'),
    );
    expect(completion.event.payload.occurrence).toBe('2026-12-19');
    expect(completion.event.dedupKey).toBe('quest.completed:0193d0b0-0000-7000-8000-000000000001:2026-12-19');
    expect(completion.changes).toEqual({ due_on: '2026-12-20', due_at: null, due_tz: null });
  });

  it('überspringt verpasste Termine', () => {
    const completion = completeQuest(
      quest({ recurrence_rule: 'FREQ=DAILY', due_on: '2026-12-16' }),
      berlin('2026-12-19T09:00:00.000Z'),
    );
    expect(completion.event.payload.occurrence).toBe('2026-12-16');
    expect(completion.changes).toEqual({ due_on: '2026-12-20', due_at: null, due_tz: null });
  });

  it('gibt einer wiederkehrenden Quest ohne Termin einen', () => {
    const completion = completeQuest(quest({ recurrence_rule: 'FREQ=WEEKLY' }), berlin('2026-12-19T09:00:00.000Z'));
    expect(completion.event.payload.occurrence).toBe('2026-12-19');
    expect(completion.changes).toEqual({ due_on: '2026-12-26', due_at: null, due_tz: null });
  });

  it('behält bei Terminen Uhrzeit und Zone, auch über die Sommerzeit', () => {
    const completion = completeQuest(
      quest({
        recurrence_rule: 'FREQ=WEEKLY',
        due_on: '2027-03-22',
        due_at: '2027-03-22T17:00:00.000Z',
        due_tz: 'Europe/Berlin',
      }),
      berlin('2027-03-22T18:00:00.000Z'),
    );
    expect(completion.changes).toEqual({ due_on: '2027-03-29', due_at: '2027-03-29T16:00:00.000Z', due_tz: 'Europe/Berlin' });
  });

  it('zählt einen früh abgehakten Termin für seinen Tag', () => {
    // Am Freitag den Termin vom Sonntag erledigt: Der nächste ist der Sonntag danach.
    const completion = completeQuest(
      quest({ recurrence_rule: 'FREQ=WEEKLY;BYDAY=SU', due_on: '2026-12-20' }),
      berlin('2026-12-18T09:00:00.000Z'),
    );
    expect(completion.event.payload.occurrence).toBe('2026-12-20');
    expect(completion.changes).toEqual({ due_on: '2026-12-27', due_at: null, due_tz: null });
  });

  it('lehnt eine Wiederholung ab, die die App nicht weiterzählen kann', () => {
    expect(() => completeQuest(quest({ recurrence_rule: 'FREQ=HOURLY' }), berlin('2026-12-19T09:00:00.000Z'))).toThrow(RangeError);
  });
});

describe('moveQuest', () => {
  const now = berlin('2026-12-19T09:00:00.000Z');
  const movable = (status: string, overrides: Partial<CompletableQuest> = {}) => ({ ...quest(overrides), status });

  it('setzt zwischen Backlog, Aktiv und Review nur den Status', () => {
    expect(moveQuest(movable('open'), 'active', now)).toEqual({ event: null, changes: { status: 'active' } });
    expect(moveQuest(movable('active'), 'review', now)).toEqual({ event: null, changes: { status: 'review' } });
    expect(moveQuest(movable('review'), 'open', now)).toEqual({ event: null, changes: { status: 'open' } });
  });

  it('hakt beim Verschieben nach Fertig ab, mit demselben Ereignis wie das Häkchen', () => {
    const review = movable('review');
    const move = moveQuest(review, 'done', now);
    expect(move).toEqual(completeQuest(review, now));
    expect(move?.event?.dedupKey).toBe(`quest.completed:${review.id}:once`);
    expect(move?.changes).toEqual({ status: 'done' });
  });

  it('öffnet aus Fertig heraus wieder, in der Zielspalte und ohne neues Ereignis', () => {
    expect(moveQuest(movable('done'), 'active', now)).toEqual({ event: null, changes: { status: 'active' } });
    expect(moveQuest(movable('done'), 'open', now)).toEqual({ event: null, changes: { status: 'open' } });
  });

  it('tut nichts, wenn die Quest schon in der Spalte liegt oder archiviert ist', () => {
    expect(moveQuest(movable('active'), 'active', now)).toBeNull();
    expect(moveQuest(movable('done'), 'done', now)).toBeNull();
    expect(moveQuest(movable('archived'), 'active', now)).toBeNull();
  });

  it('schiebt eine wiederkehrende Quest beim Abhaken zum nächsten Termin', () => {
    const move = moveQuest(movable('open', { recurrence_rule: 'FREQ=DAILY', due_on: '2026-12-19' }), 'done', now);
    expect(move?.event?.payload.occurrence).toBe('2026-12-19');
    expect(move?.changes).toEqual({ due_on: '2026-12-20', due_at: null, due_tz: null });
  });

  it('kennt die Spalten des Boards', () => {
    expect(['open', 'active', 'review', 'done'].every(isBoardStatus)).toBe(true);
    expect(isBoardStatus('archived')).toBe(false);
    expect(isBoardStatus('Active')).toBe(false);
  });
});
