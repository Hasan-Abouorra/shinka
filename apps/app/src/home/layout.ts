/**
 * Raster von Home (Konzept: eine Spalte auf dem Smartphone, zwei auf dem Tablet, auf dem Desktop ein
 * Raster mit drei Spalten und Widgets in drei Größen). Rein und ohne React, damit Tests es prüfen.
 *
 * Wie viele Spalten passen, entscheidet die Breite neben der Navigation: ab 940 Punkten drei, also auf
 * dem Desktop ab etwa 1.200 Punkten Fensterbreite, ab 680 zwei; schmaler passt der Wochenrhythmus
 * nicht in eine Spalte (ADR 0027). Reihenfolge, Größen und ausgeblendete Widgets legt man auf dem
 * Desktop fest; sie gelten auf allen Geräten (ADR 0028).
 */
export type WidgetKey = 'main' | 'side' | 'rhythm' | 'balance' | 'upcoming' | 'levels';

export const WIDGET_KEYS: readonly WidgetKey[] = ['main', 'side', 'rhythm', 'balance', 'upcoming', 'levels'];

export const WIDGET_NAMES: Readonly<Record<WidgetKey, string>> = {
  main: 'Hauptquest',
  side: 'Nebenquests',
  rhythm: 'Wochenrhythmus',
  balance: 'Balance der Woche',
  upcoming: 'Nächste Termine',
  levels: 'Stufen',
};

export type ColumnCount = 1 | 2 | 3;

/** Größe eines Widgets: Spalten im Raster mit drei Spalten, S, M oder L. */
export type WidgetSize = 1 | 2 | 3;

export const SIZE_LABELS: Readonly<Record<WidgetSize, string>> = { 1: 'S', 2: 'M', 3: 'L' };

export interface HomeLayout {
  /** Jedes Widget genau einmal, in der Reihenfolge auf dem Bildschirm. */
  readonly order: readonly WidgetKey[];
  readonly sizes: Readonly<Record<WidgetKey, WidgetSize>>;
  readonly hidden: readonly WidgetKey[];
}

/**
 * Wie in Teil 1 auf dem Smartphone; auf dem Desktop ergeben die Größen drei volle Zeilen:
 * Hauptquest und Nebenquests, Rhythmus und Balance, Termine und Stufen.
 */
export const DEFAULT_LAYOUT: HomeLayout = {
  order: WIDGET_KEYS,
  sizes: { main: 2, side: 1, rhythm: 1, balance: 2, upcoming: 1, levels: 2 },
  hidden: [],
};

export function columnCountFor(width: number): ColumnCount {
  if (width >= 940) {
    return 3;
  }
  return width >= 680 ? 2 : 1;
}

/** Größte Breite des Inhalts je Spaltenzahl, damit Karten auf breiten Bildschirmen nicht zerfließen. */
export const HOME_MAX_WIDTH: Readonly<Record<ColumnCount, number>> = { 1: 640, 2: 980, 3: 1240 };

function isWidgetKey(value: unknown): value is WidgetKey {
  return typeof value === 'string' && (WIDGET_KEYS as readonly string[]).includes(value);
}

function isWidgetSize(value: unknown): value is WidgetSize {
  return value === 1 || value === 2 || value === 3;
}

/**
 * Raster aus dem Profil (`profiles.home_layout`), als Text oder Objekt. Was die App nicht kennt, bleibt
 * außen vor; fehlende Widgets kommen hinten dazu, etwa eines, das eine spätere Version bringt. Ohne
 * gültiges Raster gilt das mitgebrachte.
 */
export function parseLayout(raw: unknown): HomeLayout {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return DEFAULT_LAYOUT;
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return DEFAULT_LAYOUT;
  }
  const record = value as { order?: unknown; sizes?: unknown; hidden?: unknown };
  const order: WidgetKey[] = [];
  for (const key of Array.isArray(record.order) ? record.order : []) {
    if (isWidgetKey(key) && !order.includes(key)) {
      order.push(key);
    }
  }
  for (const key of WIDGET_KEYS) {
    if (!order.includes(key)) {
      order.push(key);
    }
  }
  const given = typeof record.sizes === 'object' && record.sizes !== null ? (record.sizes as Record<string, unknown>) : {};
  const sizes = Object.fromEntries(WIDGET_KEYS.map((key) => [key, isWidgetSize(given[key]) ? given[key] : DEFAULT_LAYOUT.sizes[key]])) as Record<
    WidgetKey,
    WidgetSize
  >;
  const hidden = WIDGET_KEYS.filter((key) => Array.isArray(record.hidden) && (record.hidden as unknown[]).includes(key));
  return { order, sizes, hidden };
}

/** Wie das Profil es speichert, mit Version für spätere Änderungen. */
export function serializeLayout(layout: HomeLayout): { v: 1; order: WidgetKey[]; sizes: Record<WidgetKey, WidgetSize>; hidden: WidgetKey[] } {
  return { v: 1, order: [...layout.order], sizes: { ...layout.sizes }, hidden: [...layout.hidden] };
}

export function isDefaultLayout(layout: HomeLayout): boolean {
  return JSON.stringify(serializeLayout(layout)) === JSON.stringify(serializeLayout(DEFAULT_LAYOUT));
}

/** Widgets, die nicht ausgeblendet sind, in ihrer Reihenfolge. */
export function visibleWidgets(layout: HomeLayout): WidgetKey[] {
  return layout.order.filter((key) => !layout.hidden.includes(key));
}

/** „Nach vorn“ oder „Nach hinten“: tauscht mit dem nächsten sichtbaren Widget; am Rand bleibt alles. */
export function moveWidget(layout: HomeLayout, key: WidgetKey, step: -1 | 1): HomeLayout {
  const visible = visibleWidgets(layout);
  const index = visible.indexOf(key);
  const other = index === -1 ? undefined : visible[index + step];
  if (other === undefined) {
    return layout;
  }
  const order = [...layout.order];
  const from = order.indexOf(key);
  const to = order.indexOf(other);
  order[from] = other;
  order[to] = key;
  return { ...layout, order };
}

/** Größe der Reihe nach: S, M, L, dann wieder S. */
export function cycleSize(layout: HomeLayout, key: WidgetKey): HomeLayout {
  const next = (layout.sizes[key] === 3 ? 1 : layout.sizes[key] + 1) as WidgetSize;
  return { ...layout, sizes: { ...layout.sizes, [key]: next } };
}

export function hideWidget(layout: HomeLayout, key: WidgetKey): HomeLayout {
  return layout.hidden.includes(key) ? layout : { ...layout, hidden: WIDGET_KEYS.filter((other) => other === key || layout.hidden.includes(other)) };
}

export function showWidget(layout: HomeLayout, key: WidgetKey): HomeLayout {
  return { ...layout, hidden: layout.hidden.filter((other) => other !== key) };
}

/** Spalten, die ein Widget belegt: auf dem Desktop seine Größe, auf dem Tablet nur L beide Spalten. */
export function spanOf(size: WidgetSize, columns: ColumnCount): number {
  if (columns === 3) {
    return size;
  }
  return columns === 2 && size === 3 ? 2 : 1;
}

export interface GridCell {
  readonly key: WidgetKey;
  readonly span: number;
}

/**
 * Zeilen des Rasters wie in CSS Grid ohne Lückenfüllen: Ein Widget kommt in die laufende Zeile, wenn
 * es dort noch Platz hat, sonst beginnt es eine neue.
 */
export function packRows(keys: readonly WidgetKey[], sizes: Readonly<Record<WidgetKey, WidgetSize>>, columns: ColumnCount): GridCell[][] {
  const rows: GridCell[][] = [];
  let used: number = columns;
  for (const key of keys) {
    const span = spanOf(sizes[key], columns);
    if (used + span > columns) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1]!.push({ key, span });
    used += span;
  }
  return rows;
}

/** Breite eines Widgets, das `span` Spalten belegt, bei `width` Punkten Inhalt und `gap` Abstand. */
export function cellWidth(span: number, columns: ColumnCount, width: number, gap: number): number {
  const column = (width - (columns - 1) * gap) / columns;
  return span * column + (span - 1) * gap;
}
