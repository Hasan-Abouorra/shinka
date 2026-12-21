import { describe, expect, it } from 'vitest';
import { EMPTY_FIELDS, fieldsOf, parseExerciseFields, setLabel, volumeLabel, weightLabel } from '../src/lenses/fitness/form';
import { clockOf, EXTEND_SECONDS, extendRest, isOver, remainingSeconds, restShare, startRest } from '../src/lenses/fitness/rest';
import { itemsLabel } from '../src/quests/rows';

const T0 = Date.UTC(2026, 11, 20, 17, 0);
const QUEST = '0193d0b0-0000-7000-8000-000000000001';

describe('Pausentimer', () => {
  it('rechnet vom Ende aus und stimmt auch nach einer Zeit ohne Ticks', () => {
    const timer = startRest(QUEST, 90, 'Bankdrücken, Satz 2', T0)!;
    expect(timer).toEqual({ questId: QUEST, endsAt: T0 + 90_000, totalSeconds: 90, next: 'Bankdrücken, Satz 2' });
    expect(remainingSeconds(timer, T0)).toBe(90);
    expect(remainingSeconds(timer, T0 + 200)).toBe(90);
    expect(remainingSeconds(timer, T0 + 1_000)).toBe(89);
    // Telefon 70 Sekunden gesperrt, die App hat nicht gerechnet.
    expect(remainingSeconds(timer, T0 + 70_000)).toBe(20);
    expect(isOver(timer, T0 + 89_999)).toBe(false);
    expect(isOver(timer, T0 + 90_000)).toBe(true);
    expect(remainingSeconds(timer, T0 + 600_000)).toBe(0);
  });

  it('startet ohne Pausenlänge keine Pause', () => {
    expect(startRest(QUEST, 0, '', T0)).toBeNull();
    expect(startRest(QUEST, Number.NaN, '', T0)).toBeNull();
  });

  it('verlängert um 15 Sekunden, auch eine gerade abgelaufene ab jetzt', () => {
    const timer = startRest(QUEST, 60, '', T0)!;
    const longer = extendRest(timer, EXTEND_SECONDS, T0 + 30_000);
    expect(remainingSeconds(longer, T0 + 30_000)).toBe(45);
    expect(longer.totalSeconds).toBe(75);
    const late = extendRest(timer, EXTEND_SECONDS, T0 + 65_000);
    expect(remainingSeconds(late, T0 + 65_000)).toBe(15);
  });

  it('zeigt den Anteil für den Balken und die Uhr', () => {
    const timer = startRest(QUEST, 120, '', T0)!;
    expect(restShare(timer, T0)).toBe(1);
    expect(restShare(timer, T0 + 90_000)).toBe(0.25);
    expect(restShare(timer, T0 + 200_000)).toBe(0);
    expect(clockOf(0)).toBe('0:00');
    expect(clockOf(65)).toBe('1:05');
    expect(clockOf(3725)).toBe('1:02:05');
  });
});

describe('Formular einer Übung', () => {
  it('nimmt Komma und Punkt im Gewicht, leer heißt Körpergewicht und Standardpause', () => {
    expect(parseExerciseFields({ name: '  Bank   drücken ', sets: '4', reps: '8', weight: '82,5', rest: '120' })).toEqual({
      ok: true,
      draft: { name: 'Bank drücken', sets: 4, reps: 8, weightKg: 82.5, restSeconds: 120 },
    });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Klimmzüge' })).toEqual({
      ok: true,
      draft: { name: 'Klimmzüge', sets: 3, reps: 8, weightKg: null, restSeconds: null },
    });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', weight: '0' })).toMatchObject({ ok: true, draft: { weightKg: null } });
  });

  it('sagt, was zu ändern ist', () => {
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: ' ' })).toEqual({ ok: false, message: 'Gib der Übung einen Namen.' });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', sets: '21' })).toMatchObject({ ok: false, message: expect.stringContaining('Sätze') });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', reps: '0' })).toMatchObject({ ok: false, message: expect.stringContaining('Wiederholungen') });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', weight: 'viel' })).toMatchObject({ ok: false, message: expect.stringContaining('Gewicht') });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', weight: '1000,5' })).toMatchObject({ ok: false, message: expect.stringContaining('Gewicht') });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', rest: '901' })).toMatchObject({ ok: false, message: expect.stringContaining('Pause') });
    expect(parseExerciseFields({ ...EMPTY_FIELDS, name: 'Dips', rest: '1,5' })).toMatchObject({ ok: false, message: expect.stringContaining('Pause') });
  });

  it('kürzt den Namen auf 80 Zeichen, ohne ein Emoji zu zerteilen', () => {
    const parsed = parseExerciseFields({ ...EMPTY_FIELDS, name: '💪'.repeat(90) });
    expect(parsed.ok && Array.from(parsed.draft.name)).toHaveLength(80);
  });

  it('füllt das Formular zum Bearbeiten', () => {
    expect(fieldsOf({ id: QUEST, name: 'Bankdrücken', sets: 4, reps: 8, weightKg: 82.5, restSeconds: null })).toEqual({
      name: 'Bankdrücken',
      sets: '4',
      reps: '8',
      weight: '82,5',
      rest: '',
    });
  });
});

describe('Beschriftungen', () => {
  it('schreibt Gewicht, Satz und Volumen auf Deutsch', () => {
    expect(weightLabel(82.5)).toBe('82,5 kg');
    expect(weightLabel(null)).toBe('Körpergewicht');
    expect(setLabel({ reps: 8, weightKg: 80 })).toBe('80 kg × 8');
    expect(setLabel({ reps: 12, weightKg: null })).toBe('12 Wdh.');
    expect(volumeLabel(2340.4)).toBe('2.340 kg');
  });

  it('zählt bei Fitness-Quests Sätze, bei Dev-Quests Schritte (ADR 0023), sonst erledigte Elemente', () => {
    expect(itemsLabel('fitness', { quest_id: QUEST, total: 12, done: 2 })).toBe('2 von 12 Sätzen');
    expect(itemsLabel('general', { quest_id: QUEST, total: 4, done: 1 })).toBe('1 von 4 erledigt');
    expect(itemsLabel('ritual', { quest_id: QUEST, total: 4, done: 1 })).toBe('1 von 4 erledigt');
    expect(itemsLabel('dev', { quest_id: QUEST, total: 4, done: 1 })).toBe('1 von 4 Schritten');
  });
});
