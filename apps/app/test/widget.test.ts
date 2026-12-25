import { describe, expect, it } from 'vitest';
import { COLORS } from '@shinka/ui';
import { focusLockTimer, lockTimers, nextRefresh, restLockTimer } from '../src/lock/timer';
import { pauseFocus, startFocus } from '../src/focus/focus';
import { extendRest, startRest } from '../src/lenses/fitness/rest';
import type { CompletionEventRow } from '../src/quests/progress';
import type { QuestRow } from '../src/quests/rows';
import { SIGNED_OUT_WIDGET, type TodayWidgetProps } from '../src/widget/props';
import { todayWidgetProps, widgetSurface } from '../src/widget/today';

const TODAY = '2026-12-25';
const ZONE = 'Europe/Berlin';
/** Freitag, 25. Dezember 2026, 14:30:00 in Berlin. */
const NOW = Date.parse('2026-12-25T13:30:00Z');

let next = 0;

function quest(overrides: Partial<QuestRow> = {}): QuestRow {
  next += 1;
  return {
    id: `q${next}`,
    title: `Quest ${next}`,
    lens: 'general',
    status: 'open',
    priority: 0,
    due_on: TODAY,
    due_at: null,
    due_tz: null,
    recurrence_rule: null,
    payload: '{"v":1}',
    mission_id: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

function completed(questId: string, occurrence = 'once'): CompletionEventRow {
  return { type: 'quest.completed', local_day: TODAY, dedup_key: `quest.completed:${questId}:${occurrence}`, payload: JSON.stringify({ questId, occurrence }) };
}

describe('Widget „Heute“ (ADR 0035, Punkt 8)', () => {
  it('zeigt dieselbe Hauptquest und denselben Fortschritt wie Home, mit Datum und den Farben der Welt', () => {
    const lesen = quest({ title: 'Lesen', priority: 1 });
    const laufen = quest({ title: 'Laufen', priority: 2 });
    const morgen = quest({ title: 'Morgen', priority: 3, due_on: '2026-12-26' });
    const fertig = quest({ title: 'Fertig', status: 'done' });
    const props = todayWidgetProps([lesen, laufen, morgen, fertig], [completed(fertig.id)], TODAY, COLORS.asa);
    expect(props).toEqual<TodayWidgetProps>({
      day: 'Freitag, 25. Dezember',
      progress: '1 von 3 erledigt',
      share: 0.33,
      label: 'Hauptquest',
      main: 'Laufen',
      bg: COLORS.asa.surface,
      ink: COLORS.asa.ink,
      muted: COLORS.asa.muted,
      bar: COLORS.asa.positive,
      track: COLORS.asa.surface2,
    });
  });

  it('sagt, wenn nichts ansteht oder alles erledigt ist', () => {
    expect(todayWidgetProps([], [], TODAY, COLORS.yoru)).toMatchObject({ progress: 'Heute steht nichts an.', share: 0, main: 'Für heute ist nichts geplant.' });
    const fertig = quest({ status: 'done' });
    expect(todayWidgetProps([fertig], [completed(fertig.id)], TODAY, COLORS.yoru)).toMatchObject({
      progress: '1 von 1 erledigt',
      share: 1,
      main: 'Für heute ist alles erledigt.',
    });
  });

  it('zeigt abgemeldet nichts aus einem Konto', () => {
    expect(SIGNED_OUT_WIDGET.label).toBe('');
    expect(SIGNED_OUT_WIDGET.main).toBe('Öffne SHINKA, um deinen Tag zu sehen.');
  });

  it('schreibt nur Änderungen und nach dem Abmelden nichts mehr, bis ein Konto die App wieder nutzt', () => {
    const written: TodayWidgetProps[] = [];
    const surface = widgetSurface((props) => written.push(props));
    const first = todayWidgetProps([quest({ title: 'Lesen' })], [], TODAY, COLORS.yoru);
    surface.show(first);
    surface.show({ ...first });
    expect(written).toEqual([first]);
    surface.clear(SIGNED_OUT_WIDGET);
    surface.show(first);
    expect(written).toEqual([first, SIGNED_OUT_WIDGET]);
    surface.resume();
    surface.show(first);
    expect(written).toEqual([first, SIGNED_OUT_WIDGET, first]);
  });
});

describe('Timer auf dem Sperrbildschirm (ADR 0035, Punkt 9)', () => {
  it('zählt die Pause in Schritten von 5 Sekunden herunter, aufgerundet, mit dem Ende als Uhrzeit', () => {
    const rest = startRest('q1', 90, 'Bankdrücken, Satz 2', NOW)!;
    const start = restLockTimer(rest, NOW, ZONE)!;
    expect(start).toEqual({
      id: 'rest',
      questId: 'q1',
      title: 'Pause',
      line: 'noch 1:30 · bis 14:31',
      share: 1,
      endsAt: NOW + 90_000,
      refreshAt: NOW + 5_000,
    });
    expect(restLockTimer(rest, NOW + 2_700, ZONE)!.line).toBe('noch 1:30 · bis 14:31');
    expect(restLockTimer(rest, NOW + 5_000, ZONE)).toMatchObject({ line: 'noch 1:25 · bis 14:31', refreshAt: NOW + 10_000 });
    expect(restLockTimer(rest, NOW + 87_500, ZONE)).toMatchObject({ line: 'noch 0:05 · bis 14:31', refreshAt: NOW + 90_000 });
    expect(restLockTimer(rest, NOW + 90_000, ZONE)).toBeNull();
    // Die Übung nennt der Sperrbildschirm nicht.
    expect(JSON.stringify(start)).not.toContain('Bankdrücken');
  });

  it('rechnet nach „+15 s“ mit der neuen Länge', () => {
    const rest = extendRest(startRest('q1', 90, '', NOW)!, 15, NOW + 60_000);
    expect(restLockTimer(rest, NOW + 60_000, ZONE)).toMatchObject({ line: 'noch 0:45 · bis 14:31', share: 0.43 });
  });

  it('zeigt die Fokus-Session in Minuten, pausiert ohne Ende und ohne den Titel der Quest', () => {
    const session = startFocus('q2', 'Geheime Quest', 25, NOW);
    expect(focusLockTimer(session, NOW, ZONE)).toEqual({
      id: 'focus',
      questId: 'q2',
      title: 'Fokus',
      line: 'noch 25 Min. · bis 14:55',
      share: 1,
      endsAt: NOW + 25 * 60_000,
      refreshAt: NOW + 60_000,
    });
    expect(focusLockTimer(session, NOW + 61_000, ZONE)).toMatchObject({ line: 'noch 24 Min. · bis 14:55', refreshAt: NOW + 120_000 });
    const paused = pauseFocus(session, NOW + 10 * 60_000);
    expect(focusLockTimer(paused, NOW + 20 * 60_000, ZONE)).toEqual({
      id: 'focus',
      questId: 'q2',
      title: 'Fokus pausiert',
      line: 'noch 15 Min.',
      share: 0.6,
      endsAt: null,
      refreshAt: null,
    });
    expect(JSON.stringify(focusLockTimer(session, NOW, ZONE))).not.toContain('Geheime');
  });

  it('zeigt mit ausgeschaltetem Schalter nichts und plant den nächsten Wechsel des Textes', () => {
    const rest = startRest('q1', 60, '', NOW)!;
    const session = startFocus('q2', 'Lesen', 25, NOW - 30_000);
    const timers = lockTimers(session, rest, true, NOW, ZONE);
    expect(timers.map((timer) => timer.id)).toEqual(['rest', 'focus']);
    expect(nextRefresh(timers)).toBe(NOW + 5_000);
    expect(lockTimers(session, rest, false, NOW, ZONE)).toEqual([]);
    expect(lockTimers(null, null, true, NOW, ZONE)).toEqual([]);
    expect(nextRefresh([focusLockTimer(pauseFocus(session, NOW), NOW, ZONE)!])).toBeNull();
  });

  it('nimmt ohne gültige Zone UTC, statt zu scheitern', () => {
    const rest = startRest('q1', 90, '', NOW)!;
    expect(restLockTimer(rest, NOW, 'Mond/Basis')!.line).toBe('noch 1:30 · bis 13:31');
  });
});
