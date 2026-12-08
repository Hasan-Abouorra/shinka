import { createUuidV7, type EntityId, type UserId, type UuidSource } from '../src';

/** Feste Quelle für reproduzierbare Tests: Die Zeit läuft pro ID eine Millisekunde weiter. */
export function fixedSource(start: number = Date.UTC(2026, 11, 8, 7, 0, 0)): UuidSource {
  let now = start;
  let counter = 0;
  return {
    now: () => now++,
    randomBytes: (target) => {
      for (let index = 0; index < target.length; index += 1) {
        target[index] = (counter * 31 + index * 7 + 13) & 0xff;
      }
      counter += 1;
    },
  };
}

const source = fixedSource(Date.UTC(2026, 0, 1));

export function newUserId(): UserId {
  return createUuidV7<'user'>(source);
}

export function newEntityId(): EntityId {
  return createUuidV7<'entity'>(source);
}
