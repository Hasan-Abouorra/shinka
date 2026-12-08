import { describe, expect, it } from 'vitest';
import {
  createEvent,
  createUuidV7,
  EVENT_TYPES,
  type AnyDomainEvent,
  type EntityId,
  type UserId,
  type UuidSource,
} from '@shinka/core';
import { eventPayloads, parsePayload } from '../src';

let tick = Date.UTC(2026, 11, 8, 8, 0, 0);
const source: UuidSource = {
  now: () => tick++,
  randomBytes: (target) => target.fill(42),
};
const user = createUuidV7<'user'>(source) satisfies UserId;
const id = (): EntityId => createUuidV7<'entity'>(source);
const base = { userId: user, occurredAt: '2026-12-08T08:00:00+01:00', localDay: '2026-12-08' } as const;

const samples: AnyDomainEvent[] = [
  createEvent(
    {
      ...base,
      type: 'quest.completed',
      payload: { v: 1, questId: id(), occurrence: '2026-12-08', stat: 'FIT', effortMinutes: 50 },
    },
    source,
  ),
  createEvent({ ...base, type: 'dev.step_completed', payload: { v: 1, questId: id(), itemId: id() } }, source),
  createEvent(
    {
      ...base,
      type: 'fitness.set_logged',
      payload: { v: 1, questId: id(), itemId: id(), reps: 8, weightKg: null },
    },
    source,
  ),
  createEvent(
    { ...base, type: 'language.card_reviewed', payload: { v: 1, cardId: id(), rating: 1, method: 'listening' } },
    source,
  ),
  createEvent(
    { ...base, type: 'knowledge.insight_captured', payload: { v: 1, questId: id(), noteId: id() } },
    source,
  ),
  createEvent({ ...base, type: 'focus.session_completed', payload: { v: 1, questId: null, minutes: 25 } }, source),
];

describe('Ereignisse des Kerns und ihre Schemas', () => {
  it('haben für jeden Ereignistyp ein Schema', () => {
    for (const type of EVENT_TYPES) {
      expect(eventPayloads[type]).toBeDefined();
    }
    expect(Object.keys(eventPayloads).sort()).toEqual([...EVENT_TYPES].sort());
  });

  it.each(samples.map((event) => [event.type, event] as const))(
    'akzeptieren ein vom Kern erzeugtes Ereignis %s',
    (_type, event) => {
      const result = parsePayload(eventPayloads[event.type], event.payload);
      expect(result.ok).toBe(true);
    },
  );
});
