import { describe, expect, it } from 'vitest';
import { dedupKeyFor, xpByStat, type AnyDomainEvent, type EventId, type UserId } from '@shinka/core';
import {
  bestOf,
  DEFAULT_REST_SECONDS,
  exerciseKey,
  isBetter,
  isRecord,
  itemPayloads,
  loggedSetPayload,
  nextSetOf,
  occurrenceOf,
  parsePayload,
  restSecondsOf,
  setLoggedEvent,
  stepReps,
  stepWeight,
  workoutOf,
  upcomingAfter,
  type LoggedSet,
  type PlannedExercise,
} from '../src';

/** UUIDv7 mit Zeit in Millisekunden; spätere Zeiten sortieren dahinter. */
function id(ms: number, n = 0): string {
  const hex = ms.toString(16).padStart(12, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7000-8000-${n.toString(16).padStart(12, '0')}`;
}

const T0 = Date.UTC(2026, 11, 14, 17, 0);
const MINUTE = 60_000;
const QUEST = id(T0 - 10 * 24 * 60 * MINUTE, 1);
const OTHER_QUEST = id(T0 - 20 * 24 * 60 * MINUTE, 2);

const bench: PlannedExercise = { id: id(T0 - 9e8, 10), name: 'Bankdrücken', sets: 3, reps: 8, weightKg: 80, restSeconds: 120 };
const pullUps: PlannedExercise = { id: id(T0 - 9e8, 11), name: 'Klimmzüge', sets: 2, reps: 8, weightKg: null, restSeconds: null };

let counter = 100;
function logged(at: number, exercise: PlannedExercise, occurrence: string, reps: number, weightKg: number | null, questId = QUEST): LoggedSet {
  counter += 1;
  return { id: id(at, counter), questId, exerciseId: exercise.id, exercise: exercise.name, occurrence, reps, weightKg };
}

describe('Satz-Nutzlasten', () => {
  it('hebt Sätze der Version 1 auf Version 2 mit der einmaligen Einheit', () => {
    const parsed = parsePayload(itemPayloads.set, { v: 1, exercise: 'Bankdrücken', reps: 8, weightKg: 80 });
    expect(parsed).toEqual({
      ok: true,
      fromVersion: 1,
      payload: { v: 2, exercise: 'Bankdrücken', reps: 8, weightKg: 80, occurrence: 'once' },
    });
  });

  it('prüft Übungen des Plans', () => {
    const exercise = itemPayloads.exercise.current;
    expect(exercise.safeParse({ v: 1, name: 'Bankdrücken', sets: 4, reps: 8, weightKg: 80, restSeconds: 120 }).success).toBe(true);
    expect(exercise.safeParse({ v: 1, name: 'Dips', sets: 3, reps: 12, weightKg: null }).success).toBe(true);
    expect(exercise.safeParse({ v: 1, name: 'Dips', sets: 21, reps: 12, weightKg: null }).success).toBe(false);
    expect(exercise.safeParse({ v: 1, name: 'Dips', sets: 3, reps: 12, weightKg: null, restSeconds: 901 }).success).toBe(false);
    expect(exercise.safeParse({ v: 1, name: '', sets: 3, reps: 12, weightKg: null }).success).toBe(false);
  });

  it('baut die Nutzlast eines absolvierten Satzes, die das Schema annimmt', () => {
    const payload = loggedSetPayload(bench, '2026-12-14', { reps: 8, weightKg: 82.5 });
    expect(payload).toEqual({ v: 2, exerciseId: bench.id, exercise: 'Bankdrücken', occurrence: '2026-12-14', reps: 8, weightKg: 82.5 });
    expect(itemPayloads.set.current.safeParse(payload).success).toBe(true);
  });
});

describe('occurrenceOf', () => {
  it('nimmt bei wiederkehrenden Quests den fälligen Termin, sonst „once“', () => {
    expect(occurrenceOf({ recurrence_rule: 'FREQ=WEEKLY;BYDAY=MO', due_on: '2026-12-14' }, '2026-12-15')).toBe('2026-12-14');
    expect(occurrenceOf({ recurrence_rule: 'FREQ=DAILY', due_on: null }, '2026-12-15')).toBe('2026-12-15');
    expect(occurrenceOf({ recurrence_rule: null, due_on: '2026-12-14' }, '2026-12-15')).toBe('once');
    expect(occurrenceOf({ recurrence_rule: '', due_on: '2026-12-14' }, '2026-12-15')).toBe('once');
  });
});

describe('workoutOf', () => {
  const session = { questId: QUEST, occurrence: '2026-12-14' };
  const lastWeek = [
    logged(T0 - 7 * 1440 * MINUTE, bench, '2026-12-07', 8, 80),
    logged(T0 - 7 * 1440 * MINUTE + MINUTE, bench, '2026-12-07', 8, 80),
    logged(T0 - 7 * 1440 * MINUTE + 2 * MINUTE, bench, '2026-12-07', 7, 80),
  ];
  const twoWeeksAgo = [logged(T0 - 14 * 1440 * MINUTE, bench, '2026-11-30', 5, 82.5)];

  it('beginnt eine Einheit leer und schlägt den Plan vor', () => {
    const workout = workoutOf([bench, pullUps], [...twoWeeksAgo, ...lastWeek], session);
    expect(workout).toMatchObject({ plannedSets: 5, doneSets: 0, volume: 0, startedAt: null, planDone: false, records: 0, lastAt: null });
    expect(workout.lastVolume).toBe(8 * 80 + 8 * 80 + 7 * 80);
    expect(nextSetOf(workout, null)).toEqual({
      exerciseId: bench.id,
      number: 1,
      extra: false,
      values: { reps: 8, weightKg: 80 },
      last: { reps: 8, weightKg: 80 },
    });
  });

  it('zählt Sätze der Einheit, übernimmt den letzten Satz und kennt „Letztes Mal“ je Nummer', () => {
    const today = [logged(T0, bench, '2026-12-14', 8, 82.5), logged(T0 + 3 * MINUTE, bench, '2026-12-14', 8, 82.5)];
    const workout = workoutOf([bench, pullUps], [...lastWeek, ...today], session);
    expect(workout.doneSets).toBe(2);
    expect(workout.volume).toBe(2 * 8 * 82.5);
    expect(workout.startedAt).toBe(T0);
    expect(workout.lastAt).toBe(T0 + 3 * MINUTE);
    expect(nextSetOf(workout, null)).toEqual({
      exerciseId: bench.id,
      number: 3,
      extra: false,
      values: { reps: 8, weightKg: 82.5 },
      last: { reps: 7, weightKg: 80 },
    });
  });

  it('springt nach dem letzten geplanten Satz zur nächsten Übung und erlaubt Zusatzsätze', () => {
    const today = [0, 1, 2].map((n) => logged(T0 + n * MINUTE, bench, '2026-12-14', 8, 80));
    const workout = workoutOf([bench, pullUps], today, session);
    expect(nextSetOf(workout, null)).toMatchObject({ exerciseId: pullUps.id, number: 1, values: { reps: 8, weightKg: null }, last: null });
    expect(nextSetOf(workout, bench.id)).toMatchObject({ exerciseId: bench.id, number: 4, extra: true });
    expect(workout.planDone).toBe(false);
  });

  it('meldet den Plan als erledigt und hat dann keinen nächsten Satz', () => {
    const today = [
      ...[0, 1, 2].map((n) => logged(T0 + n * MINUTE, bench, '2026-12-14', 8, 80)),
      ...[3, 4].map((n) => logged(T0 + n * MINUTE, pullUps, '2026-12-14', 10, null)),
    ];
    const workout = workoutOf([bench, pullUps], today, session);
    expect(workout.planDone).toBe(true);
    expect(nextSetOf(workout, null)).toBeNull();
    expect(workoutOf([], today, session).planDone).toBe(false);
  });

  it('trennt Einheiten nach Quest und Termin; nach dem Abhaken beginnt die nächste leer', () => {
    const today = [logged(T0, bench, '2026-12-14', 8, 80)];
    const next = workoutOf([bench], today, { questId: QUEST, occurrence: '2026-12-21' });
    expect(next.doneSets).toBe(0);
    expect(next.exercises[0]!.last.map((set) => set.weightKg)).toEqual([80]);
  });

  it('findet „Letztes Mal“ und Bestleistung auch in anderen Quests über den Namen', () => {
    const elsewhere = { ...bench, id: id(T0, 99), name: '  bankdrücken ' };
    const fromOtherQuest = logged(T0 - 2 * 1440 * MINUTE, elsewhere, 'once', 6, 85, OTHER_QUEST);
    const workout = workoutOf([bench], [...lastWeek, fromOtherQuest], session);
    expect(workout.exercises[0]!.last).toEqual([fromOtherQuest]);
    expect(workout.exercises[0]!.best).toEqual({ reps: 6, weightKg: 85 });
  });

  it('ordnet Sätze aus Version 1 ohne Übung über den Namen zu', () => {
    const old: LoggedSet = { id: id(T0, 500), questId: QUEST, exerciseId: null, exercise: 'Bankdrücken', occurrence: 'once', reps: 8, weightKg: 80 };
    const workout = workoutOf([bench], [old], { questId: QUEST, occurrence: 'once' });
    expect(workout.exercises[0]!.done).toEqual([old]);
  });
});

describe('upcomingAfter', () => {
  const session = { questId: QUEST, occurrence: '2026-12-14' };

  it('bleibt bei der Übung, bis ihre Sätze erledigt sind, und springt dann zur nächsten offenen', () => {
    const one = workoutOf([bench, pullUps], [logged(T0, bench, '2026-12-14', 8, 80)], session);
    expect(upcomingAfter(one, bench.id)).toEqual({ exerciseId: bench.id, number: 3 });
    const two = workoutOf([bench, pullUps], [0, 1].map((n) => logged(T0 + n * MINUTE, bench, '2026-12-14', 8, 80)), session);
    expect(upcomingAfter(two, bench.id)).toEqual({ exerciseId: pullUps.id, number: 1 });
  });

  it('meldet nach dem letzten geplanten Satz nichts mehr, auch nach einem Zusatzsatz', () => {
    const almost = workoutOf(
      [bench, pullUps],
      [...[0, 1, 2].map((n) => logged(T0 + n * MINUTE, bench, '2026-12-14', 8, 80)), logged(T0 + 3 * MINUTE, pullUps, '2026-12-14', 8, null)],
      session,
    );
    expect(upcomingAfter(almost, pullUps.id)).toBeNull();
    expect(upcomingAfter(almost, bench.id)).toEqual({ exerciseId: pullUps.id, number: 2 });
  });
});

describe('Bestleistungen der Einheit', () => {
  it('zählt Sätze, die beim Absolvieren besser waren als alles davor', () => {
    const session = { questId: QUEST, occurrence: '2026-12-14' };
    const history = [logged(T0 - 7 * 1440 * MINUTE, bench, '2026-12-07', 8, 80)];
    const today = [
      logged(T0, bench, '2026-12-14', 8, 82.5),
      logged(T0 + MINUTE, bench, '2026-12-14', 8, 82.5),
      logged(T0 + 2 * MINUTE, bench, '2026-12-14', 9, 82.5),
    ];
    expect(workoutOf([bench], [...history, ...today], session).records).toBe(2);
    // Ohne frühere Sätze ist der erste keine Bestleistung, der zweite schwerere schon.
    expect(workoutOf([bench], today, session).records).toBe(1);
  });
});

describe('Bestleistung', () => {
  it('ist schwerer, bei gleichem Gewicht mit mehr Wiederholungen', () => {
    expect(isBetter({ reps: 5, weightKg: 82.5 }, { reps: 8, weightKg: 80 })).toBe(true);
    expect(isBetter({ reps: 9, weightKg: 80 }, { reps: 8, weightKg: 80 })).toBe(true);
    expect(isBetter({ reps: 8, weightKg: 80 }, { reps: 8, weightKg: 80 })).toBe(false);
    expect(isBetter({ reps: 12, weightKg: null }, { reps: 10, weightKg: null })).toBe(true);
    expect(bestOf([{ reps: 8, weightKg: 80 }, { reps: 5, weightKg: 82.5 }, { reps: 6, weightKg: 82.5 }])).toEqual({ reps: 6, weightKg: 82.5 });
    expect(bestOf([])).toBeNull();
  });

  it('zählt den allerersten Satz einer Übung nicht als Bestleistung', () => {
    expect(isRecord({ reps: 8, weightKg: 80 }, null)).toBe(false);
    expect(isRecord({ reps: 8, weightKg: 82.5 }, { reps: 8, weightKg: 80 })).toBe(true);
    expect(isRecord({ reps: 8, weightKg: 80 }, { reps: 8, weightKg: 80 })).toBe(false);
  });
});

describe('Stepper und Pause', () => {
  it('ändert das Gewicht in Schritten von 2,5 kg; unter dem ersten Schritt Körpergewicht', () => {
    expect(stepWeight(80, 1)).toBe(82.5);
    expect(stepWeight(82.5, -1)).toBe(80);
    expect(stepWeight(2.5, -1)).toBeNull();
    expect(stepWeight(null, -1)).toBeNull();
    expect(stepWeight(null, 1)).toBe(2.5);
    expect(stepWeight(1000, 1)).toBe(1000);
    expect(stepWeight(0.1 + 0.2, 1)).toBe(2.8);
  });

  it('hält Wiederholungen zwischen 1 und 1000', () => {
    expect(stepReps(8, 1)).toBe(9);
    expect(stepReps(1, -1)).toBe(1);
    expect(stepReps(1000, 1)).toBe(1000);
  });

  it('nimmt die Pause der Übung, sonst 90 Sekunden', () => {
    expect(restSecondsOf(bench)).toBe(120);
    expect(restSecondsOf(pullUps)).toBe(DEFAULT_REST_SECONDS);
    expect(restSecondsOf({ ...bench, restSeconds: 0 })).toBe(0);
  });

  it('vergleicht Übungsnamen ohne Groß- und Kleinschreibung und doppelte Leerzeichen', () => {
    expect(exerciseKey('  Schräg   Bank ')).toBe(exerciseKey('schräg bank'));
    expect(exerciseKey('ÜBUNG')).toBe('übung');
  });
});

describe('setLoggedEvent', () => {
  it('trägt die ID der Satz-Zeile im Schlüssel und bringt 5 FIT je Satz, auch doppelt hochgeladen nur einmal', () => {
    const itemId = id(T0, 777);
    const event = setLoggedEvent(QUEST, itemId, { reps: 8, weightKg: 82.5 }, { now: '2026-12-14T22:30:00.000Z', timeZone: 'Europe/Berlin' });
    expect(event).toEqual({
      type: 'fitness.set_logged',
      occurredAt: '2026-12-14T22:30:00.000Z',
      localDay: '2026-12-14',
      dedupKey: `fitness.set_logged:${itemId}`,
      payload: { v: 1, questId: QUEST, itemId, reps: 8, weightKg: 82.5 },
    });
    expect(dedupKeyFor('fitness.set_logged', event.payload)).toBe(event.dedupKey);

    const domain = (eventId: string): AnyDomainEvent => ({
      id: eventId as EventId,
      userId: id(T0, 1) as UserId,
      type: event.type,
      occurredAt: event.occurredAt,
      localDay: event.localDay,
      dedupKey: event.dedupKey,
      payload: event.payload,
    });
    expect(xpByStat([domain(id(T0, 1001)), domain(id(T0, 1002))]).FIT).toBe(5);
  });
});
