import { describe, expect, it } from 'vitest';
import { createEvent, dedupeEvents, dedupKeyFor, type AnyDomainEvent } from '../src';
import { fixedSource, newEntityId, newUserId } from './helpers';

const user = newUserId();
const quest = newEntityId();

function completion(occurrence: string, occurredAt: string, source = fixedSource()) {
  return createEvent(
    {
      type: 'quest.completed',
      userId: user,
      occurredAt,
      localDay: occurredAt.slice(0, 10),
      payload: { v: 1, questId: quest, occurrence, stat: 'FIT', effortMinutes: 45 },
    },
    source,
  );
}

describe('Fachliche Schlüssel', () => {
  it('bilden eine erledigte Quest auf Quest und Termin ab', () => {
    const key = dedupKeyFor('quest.completed', {
      v: 1,
      questId: quest,
      occurrence: '2026-12-08',
      stat: 'FIT',
      effortMinutes: 30,
    });
    expect(key).toBe(`quest.completed:${quest}:2026-12-08`);
  });

  it('lassen jede Kartenbewertung einzeln zählen', () => {
    const key = dedupKeyFor('language.card_reviewed', {
      v: 1,
      cardId: newEntityId(),
      rating: 3,
      method: 'flashcard',
    });
    expect(key).toBeNull();
  });

  it('zählen eine wiedererkannte Karte je Tag einmal', () => {
    const cardId = newEntityId();
    const key = dedupKeyFor('language.card_recognized', { v: 1, cardId, day: '2026-12-23', method: 'multiple_choice' });
    expect(key).toBe(`language.card_recognized:${cardId}:2026-12-23`);
    // Zuordnen am selben Tag ergibt denselben Schlüssel: Die Karte zählt nicht doppelt.
    expect(dedupKeyFor('language.card_recognized', { v: 1, cardId, day: '2026-12-23', method: 'matching' })).toBe(key);
    expect(dedupKeyFor('language.card_recognized', { v: 1, cardId, day: '2026-12-24', method: 'matching' })).not.toBe(key);
  });

  it('nehmen nur Text auf, damit Java und JavaScript denselben Schlüssel bilden', () => {
    const numeric = { v: 1, questId: 5, occurrence: 'once', stat: null, effortMinutes: 0 };
    expect(() => dedupKeyFor('quest.completed', numeric as never)).toThrow(TypeError);
    const empty = { v: 1, questId: '', occurrence: 'once', stat: null, effortMinutes: 0 };
    expect(() => dedupKeyFor('quest.completed', empty as never)).toThrow(TypeError);
  });
});

describe('createEvent', () => {
  it('setzt ID und fachlichen Schlüssel selbst', () => {
    const event = completion('once', '2026-12-08T07:30:00+01:00');
    expect(event.dedupKey).toBe(`quest.completed:${quest}:once`);
    expect(event.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('lehnt Zeitpunkte ohne Zeitzone und ungültige Tage ab', () => {
    expect(() => completion('once', '2026-12-08T07:30:00')).toThrow(TypeError);
    expect(() =>
      createEvent(
        {
          type: 'focus.session_completed',
          userId: user,
          occurredAt: '2026-12-08T07:30:00Z',
          localDay: '2026-02-30',
          payload: { v: 1, questId: null, minutes: 25 },
        },
        fixedSource(),
      ),
    ).toThrow(TypeError);
  });
});

describe('Rasttag', () => {
  it('trägt keinen fachlichen Schlüssel, weil Eintragen und Zurücknehmen sich abwechseln', () => {
    const event = createEvent(
      {
        type: 'rhythm.rest_day_set',
        userId: user,
        occurredAt: '2026-12-24T09:00:00+01:00',
        localDay: '2026-12-24',
        payload: { v: 1, day: '2026-12-24', rest: true },
      },
      fixedSource(),
    );
    expect(event.dedupKey).toBeNull();
    expect(dedupKeyFor('rhythm.rest_day_set', { v: 1, day: '2026-12-24', rest: false })).toBeNull();
  });
});

describe('dedupeEvents', () => {
  it('zählt ein mehrfach synchronisiertes Ereignis einmal', () => {
    const event = completion('once', '2026-12-08T07:30:00+01:00');
    const result = dedupeEvents([event, event, event]);
    expect(result.kept).toEqual([event]);
    expect(result.duplicates).toHaveLength(2);
  });

  it('behält bei gleichem fachlichem Schlüssel das früheste Ereignis', () => {
    const phone = completion('2026-12-08', '2026-12-08T18:05:00+01:00', fixedSource(1));
    const laptop = completion('2026-12-08', '2026-12-08T18:01:00+01:00', fixedSource(2));
    const result = dedupeEvents([phone, laptop]);
    expect(result.kept).toEqual([laptop]);
    expect(result.duplicates).toEqual([phone]);
  });

  it('lässt zwei echte Kartenbewertungen auf zwei Geräten bestehen', () => {
    const card = newEntityId();
    const review = (occurredAt: string, seed: number) =>
      createEvent(
        {
          type: 'language.card_reviewed',
          userId: user,
          occurredAt,
          localDay: occurredAt.slice(0, 10),
          payload: { v: 1, cardId: card, rating: 3, method: 'typing' },
        },
        fixedSource(seed),
      );
    const result = dedupeEvents([review('2026-12-08T08:00:00Z', 1), review('2026-12-08T08:00:30Z', 2)]);
    expect(result.kept).toHaveLength(2);
  });

  it('liefert unabhängig von der Eingangsreihenfolge dasselbe Ergebnis', () => {
    const events: AnyDomainEvent[] = [
      completion('2026-12-06', '2026-12-06T10:00:00Z', fixedSource(1)),
      completion('2026-12-07', '2026-12-07T10:00:00Z', fixedSource(2)),
      completion('2026-12-07', '2026-12-07T09:00:00Z', fixedSource(3)),
      completion('2026-12-08', '2026-12-08T10:00:00Z', fixedSource(4)),
    ];
    const forward = dedupeEvents(events).kept.map((e) => e.id);
    const backward = dedupeEvents([...events].reverse()).kept.map((e) => e.id);
    expect(backward).toEqual(forward);
    expect(forward).toHaveLength(3);
  });
});
