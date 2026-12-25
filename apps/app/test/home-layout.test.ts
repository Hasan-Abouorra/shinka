import { describe, expect, it } from 'vitest';
import type { SyncClient } from '../src/sync/sync-client';
import { saveHomeLayout, type Profile } from '../src/account/profile';
import {
  DEFAULT_LAYOUT,
  WIDGET_KEYS,
  cellWidth,
  cycleSize,
  hideWidget,
  isDefaultLayout,
  moveWidget,
  packRows,
  parseLayout,
  serializeLayout,
  showWidget,
  spanOf,
  visibleWidgets,
  type HomeLayout,
} from '../src/home/layout';

function rows(layout: HomeLayout, columns: 1 | 2 | 3): string[] {
  return packRows(visibleWidgets(layout), layout.sizes, columns).map((row) => row.map((cell) => `${cell.key}:${cell.span}`).join(' '));
}

describe('Raster von Home lesen', () => {
  it('nimmt ohne gültiges Raster das mitgebrachte', () => {
    for (const raw of [null, undefined, '', 'kein JSON', '[]', 3, '"main"']) {
      expect(parseLayout(raw)).toEqual(DEFAULT_LAYOUT);
    }
    expect(isDefaultLayout(parseLayout('{}'))).toBe(true);
  });

  it('liest Text wie aus SQLite und lässt Unbekanntes und Doppeltes außen vor', () => {
    const layout = parseLayout(
      JSON.stringify({ v: 1, order: ['rhythm', 'main', 'widget-aus-der-zukunft', 'rhythm'], sizes: { main: 3, rhythm: 7, side: '2' }, hidden: ['levels', 'quatsch'] }),
    );
    // Fehlende Widgets kommen hinten dazu, in der mitgebrachten Reihenfolge.
    expect(layout.order).toEqual(['rhythm', 'main', 'side', 'balance', 'upcoming', 'levels']);
    expect(layout.sizes).toEqual({ ...DEFAULT_LAYOUT.sizes, main: 3 });
    expect(layout.hidden).toEqual(['levels']);
    expect(serializeLayout(layout)).toEqual({ v: 1, order: layout.order, sizes: layout.sizes, hidden: ['levels'] });
    expect(parseLayout(serializeLayout(layout))).toEqual(layout);
  });
});

describe('Raster anpassen', () => {
  it('verschiebt nach vorn und hinten, über Ausgeblendetes hinweg, und bleibt am Rand stehen', () => {
    expect(moveWidget(DEFAULT_LAYOUT, 'rhythm', -1).order).toEqual(['main', 'rhythm', 'side', 'balance', 'upcoming', 'levels']);
    expect(moveWidget(DEFAULT_LAYOUT, 'rhythm', 1).order).toEqual(['main', 'side', 'balance', 'rhythm', 'upcoming', 'levels']);
    expect(moveWidget(DEFAULT_LAYOUT, 'main', -1)).toBe(DEFAULT_LAYOUT);
    expect(moveWidget(DEFAULT_LAYOUT, 'levels', 1)).toBe(DEFAULT_LAYOUT);
    // Ausgeblendet ist die Balance: „Nach hinten“ tauscht den Rhythmus mit den Terminen.
    const hidden = hideWidget(DEFAULT_LAYOUT, 'balance');
    expect(moveWidget(hidden, 'rhythm', 1).order).toEqual(['main', 'side', 'upcoming', 'balance', 'rhythm', 'levels']);
    // Ein ausgeblendetes Widget verschiebt man nicht.
    expect(moveWidget(hidden, 'balance', -1)).toBe(hidden);
  });

  it('wechselt die Größe S, M, L und wieder S', () => {
    let layout = DEFAULT_LAYOUT;
    const sizes: number[] = [];
    for (let index = 0; index < 4; index += 1) {
      layout = cycleSize(layout, 'side');
      sizes.push(layout.sizes.side);
    }
    expect(sizes).toEqual([2, 3, 1, 2]);
    expect(DEFAULT_LAYOUT.sizes.side).toBe(1);
  });

  it('blendet aus und wieder ein, ohne Doppeltes', () => {
    const once = hideWidget(hideWidget(DEFAULT_LAYOUT, 'levels'), 'main');
    expect(once.hidden).toEqual(['main', 'levels']);
    expect(hideWidget(once, 'levels')).toBe(once);
    expect(visibleWidgets(once)).toEqual(['side', 'rhythm', 'balance', 'upcoming']);
    expect(showWidget(once, 'main').hidden).toEqual(['levels']);
    expect(isDefaultLayout(showWidget(showWidget(once, 'main'), 'levels'))).toBe(true);
  });
});

describe('Zeilen des Rasters', () => {
  it('füllt auf dem Desktop drei Zeilen, auf dem Tablet belegt nur L beide Spalten', () => {
    expect(rows(DEFAULT_LAYOUT, 3)).toEqual(['main:2 side:1', 'rhythm:1 balance:2', 'upcoming:1 levels:2']);
    expect(rows(DEFAULT_LAYOUT, 2)).toEqual(['main:1 side:1', 'rhythm:1 balance:1', 'upcoming:1 levels:1']);
    expect(rows(DEFAULT_LAYOUT, 1)).toEqual(WIDGET_KEYS.map((key) => `${key}:1`));
    expect([1, 2, 3].map((size) => spanOf(size as 1 | 2 | 3, 2))).toEqual([1, 1, 2]);
  });

  it('beginnt eine neue Zeile, wenn ein Widget nicht mehr passt, wie CSS Grid ohne Lückenfüllen', () => {
    const wide = cycleSize(DEFAULT_LAYOUT, 'balance');
    expect(rows(wide, 3)).toEqual(['main:2 side:1', 'rhythm:1', 'balance:3', 'upcoming:1 levels:2']);
    expect(rows(wide, 2)).toEqual(['main:1 side:1', 'rhythm:1', 'balance:2', 'upcoming:1 levels:1']);
    expect(rows(hideWidget(DEFAULT_LAYOUT, 'side'), 3)).toEqual(['main:2 rhythm:1', 'balance:2 upcoming:1', 'levels:2']);
  });

  it('rechnet Breiten wie ein Raster: Spalten gleich breit, ein M über eine Lücke', () => {
    // 1.200 Punkte Fenster: 952 neben der Seitenleiste, 912 ohne den Innenabstand.
    expect(cellWidth(1, 3, 912, 18)).toBe(292);
    expect(cellWidth(2, 3, 912, 18)).toBe(602);
    expect(cellWidth(3, 3, 912, 18)).toBe(912);
    expect(cellWidth(1, 2, 700, 18)).toBe(341);
  });
});

describe('Raster speichern', () => {
  function fakeClient(): { client: SyncClient; calls: unknown[][] } {
    const calls: unknown[][] = [];
    const writer = {
      insert: (...args: unknown[]) => {
        calls.push(['insert', ...args]);
        return Promise.resolve('p1');
      },
      update: (...args: unknown[]) => {
        calls.push(['update', ...args]);
        return Promise.resolve();
      },
    };
    return { client: { writer, session: { userId: 'u1' } } as unknown as SyncClient, calls };
  }

  const profile = (exists: boolean): Profile => ({
    exists,
    timeZone: 'Europe/Berlin',
    settings: { captureVocabulary: { hantel: 'fitness' } },
    vocabulary: { hantel: 'fitness' },
    displayName: null,
    createdAt: null,
    homeLayout: DEFAULT_LAYOUT,
    world: 'yoru',
    intensity: 'subtle',
    weeklyTarget: 5,
    adaptationMode: 'suggest',
    xpToasts: false,
    titleKey: null,
    lightKey: null,
    onboarding: null,
  });

  it('schreibt in die eigene Spalte, legt ein fehlendes Profil an und setzt mit null zurück', async () => {
    const { client, calls } = fakeClient();
    const layout = hideWidget(DEFAULT_LAYOUT, 'levels');
    await saveHomeLayout(client, profile(true), layout);
    await saveHomeLayout(client, profile(false), layout);
    await saveHomeLayout(client, profile(true), null);
    expect(calls).toEqual([
      ['update', 'profiles', 'u1', { home_layout: serializeLayout(layout) }],
      [
        'insert',
        'profiles',
        { timezone: 'Europe/Berlin', app_locale: 'de', settings: { captureVocabulary: { hantel: 'fitness' } }, home_layout: serializeLayout(layout) },
        { id: 'u1' },
      ],
      ['update', 'profiles', 'u1', { home_layout: null }],
    ]);
  });
});
