import { describe, expect, it, vi } from 'vitest';
import { dueOf } from '@shinka/core';
import { captureQuest, learnFromCorrection, MAX_VOCABULARY_SIZE, parseWhen } from '../src';
import { CAPTURE_EXAMPLES, CAPTURE_TODAY, type CaptureExample } from './capture-examples';

const context = { today: CAPTURE_TODAY };

describe('Typerkennung: fester Testsatz', () => {
  it('umfasst mindestens 200 verschiedene Sätze', () => {
    expect(CAPTURE_EXAMPLES.length).toBeGreaterThanOrEqual(200);
    expect(new Set(CAPTURE_EXAMPLES.map((example) => example.input)).size).toBe(CAPTURE_EXAMPLES.length);
  });

  it.each(CAPTURE_EXAMPLES.map((example) => [example.input, example] as const))('%s', (_input, example: CaptureExample) => {
    const result = captureQuest(example.input, context);
    if (example.decision === 'suggest') {
      expect(result.decision).toBe('suggest');
      expect(result.suggestions).toContain(example.lens);
    } else {
      expect(result.lens).toBe(example.lens);
      if (example.decision === 'default') {
        expect(result.decision).toBe('default');
      } else {
        expect(['switch', 'default']).toContain(result.decision);
      }
    }
    if (example.title !== undefined) {
      expect(result.title).toBe(example.title);
    }
    if (example.due !== undefined) {
      expect(result.due?.day ?? null).toBe(example.due);
    }
    if (example.time !== undefined) {
      expect(result.due?.time ?? null).toBe(example.time);
    }
    if (example.recurrence !== undefined) {
      expect(result.recurrence).toBe(example.recurrence);
    }
    if (example.priority !== undefined) {
      expect(result.priority).toBe(example.priority);
    }
    if (example.durationMinutes !== undefined) {
      expect(result.durationMinutes).toBe(example.durationMinutes);
    }
    if (example.details !== undefined) {
      expect(result.details).toMatchObject(example.details);
    }
  });
});

describe('captureQuest', () => {
  it('erklärt seine Entscheidung mit den gefundenen Signalen', () => {
    const result = captureQuest('Morgen 18 Uhr Push Day, 4 × 8 mit 80 kg', context);
    expect(result.signals).toContainEqual({ lens: 'fitness', signal: 'Sätze × Wiederholungen', weight: 4 });
    expect(result.confidence).toBeGreaterThan(0.8);
  });

  it('übernimmt eine vom Nutzer gewählte Lens samt ihren Angaben', () => {
    const result = captureQuest('Buch kaufen', { ...context, lens: 'general' });
    expect(result.lens).toBe('general');
    expect(result.decision).toBe('chosen');
    expect(result.details).toEqual({ lens: 'general' });
  });

  it('lässt den Titel leer, wenn nur ein Termin eingegeben wurde', () => {
    const result = captureQuest('morgen 18 Uhr', context);
    expect(result.title).toBe('');
    expect(result.due).toEqual({ day: '2026-12-09', time: '18:00' });
  });

  it('arbeitet ohne Uhr und ohne Zufall', () => {
    const now = vi.spyOn(Date, 'now');
    const random = vi.spyOn(Math, 'random');
    captureQuest('Morgen 18 Uhr Push Day, 4 × 8 mit 80 kg', context);
    expect(now).not.toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
    now.mockRestore();
    random.mockRestore();
  });

  it('lehnt einen ungültigen Bezugstag ab', () => {
    expect(() => captureQuest('Gym', { today: '8.12.2026' })).toThrow(TypeError);
  });
});

describe('parseWhen', () => {
  it('nimmt „bis“ vor einem Termin aus dem Titel', () => {
    expect(captureQuest('Winkler Kapitel 6 lesen bis Freitag', context)).toMatchObject({
      title: 'Winkler Kapitel 6 lesen',
      due: { day: '2026-12-11', time: null },
    });
    expect(captureQuest('Steuer abgeben bis zum 31.12.', context).title).toBe('Steuer abgeben');
    expect(captureQuest('Send report by Friday', context).title).toBe('Send report');
    // Ohne Termin dahinter bleibt das Wort im Titel.
    expect(captureQuest('Bis ans Ende lesen', context).title).toBe('Bis ans Ende lesen');
  });

  it('übergeht unmögliche Daten und Uhrzeiten', () => {
    expect(parseWhen('Abgabe 31.02.', CAPTURE_TODAY).day).toBeNull();
    expect(parseWhen('um 25 Uhr', CAPTURE_TODAY).time).toBeNull();
  });

  it('liest Daten ohne Jahr als nächsten solchen Tag', () => {
    expect(parseWhen('am 8.12.', CAPTURE_TODAY).day).toBe('2026-12-08');
    expect(parseWhen('am 7.12.', CAPTURE_TODAY).day).toBe('2027-12-07');
    expect(parseWhen('12. Januar', CAPTURE_TODAY).day).toBe('2027-01-12');
  });

  it('unterscheidet den Wochentag von „nächsten“', () => {
    expect(parseWhen('Dienstag', CAPTURE_TODAY).day).toBe('2026-12-08');
    expect(parseWhen('nächsten Dienstag', CAPTURE_TODAY).day).toBe('2026-12-15');
    expect(parseWhen('in zwei Wochen', CAPTURE_TODAY).day).toBe('2026-12-22');
    expect(parseWhen('Wochenende', '2026-12-12').day).toBe('2026-12-12');
  });

  it('hält Tageszeiten und Wiederholungen auseinander', () => {
    expect(parseWhen('am Morgen joggen', CAPTURE_TODAY).day).toBeNull();
    expect(parseWhen('jeden Morgen joggen', CAPTURE_TODAY).recurrence).toBe('FREQ=DAILY');
    expect(parseWhen('montags Spanisch', CAPTURE_TODAY)).toMatchObject({
      recurrence: 'FREQ=WEEKLY;BYDAY=MO',
      day: '2026-12-14',
    });
    expect(parseWhen('werktags', '2026-12-12').day).toBe('2026-12-14');
  });

  it('versteht 12-Stunden-Zeiten', () => {
    expect(parseWhen('12am', CAPTURE_TODAY).time).toBe('00:00');
    expect(parseWhen('12 pm', CAPTURE_TODAY).time).toBe('12:00');
    expect(parseWhen('at 7:15 pm', CAPTURE_TODAY).time).toBe('19:15');
  });
});

describe('learnFromCorrection', () => {
  it('ordnet eigene Wörter nach einer Korrektur der gewählten Lens zu', () => {
    expect(captureQuest('Hikari Sync testen', context).lens).toBe('general');
    const vocabulary = learnFromCorrection({}, 'Hikari Startseite bauen', 'dev');
    const result = captureQuest('Hikari Sync testen', { ...context, vocabulary });
    expect(result.lens).toBe('dev');
    expect(result.decision).toBe('switch');
    expect(result.signals).toContainEqual({ lens: 'dev', signal: 'hikari', weight: 3 });
  });

  it('lässt bekannte Schlüsselwörter, Termine und Füllwörter unberührt', () => {
    const vocabulary = learnFromCorrection({}, 'Spanisch App morgen 18 Uhr für Hikari !!', 'dev');
    expect(Object.keys(vocabulary)).toEqual(['hikari']);
  });

  it('bleibt klein und behält die jüngsten Wörter', () => {
    let vocabulary = {};
    for (let index = 0; index < MAX_VOCABULARY_SIZE + 20; index += 1) {
      vocabulary = learnFromCorrection(vocabulary, `wort${index}x`, 'knowledge');
    }
    const keys = Object.keys(vocabulary);
    expect(keys).toHaveLength(MAX_VOCABULARY_SIZE);
    expect(keys.at(-1)).toBe(`wort${MAX_VOCABULARY_SIZE + 19}x`);
    expect(keys).not.toContain('wort0x');
  });
});

describe('Fälligkeit aus der Schnellerfassung (E12)', () => {
  it('macht aus Tag und Uhrzeit einen Termin in der Zeitzone des Profils', () => {
    const result = captureQuest('Zahnarzt morgen um 18 Uhr', context);
    expect(dueOf(result.due?.day ?? null, result.due?.time ?? null, 'Europe/Berlin')).toEqual({
      kind: 'appointment',
      at: '2026-12-09T17:00:00.000Z',
      timeZone: 'Europe/Berlin',
      day: '2026-12-09',
    });
  });

  it('macht aus einem Tag ohne Uhrzeit eine ganztägige Aufgabe', () => {
    const result = captureQuest('Wohnung putzen am Samstag', context);
    expect(dueOf(result.due?.day ?? null, result.due?.time ?? null, 'Europe/Berlin')).toEqual({
      kind: 'day',
      day: '2026-12-12',
    });
  });
});
