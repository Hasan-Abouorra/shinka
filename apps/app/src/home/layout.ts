/**
 * Raster von Home (Konzept: eine Spalte auf dem Smartphone, zwei auf dem Tablet, drei auf dem Desktop).
 * Maßgeblich ist die Breite neben der Navigation: ab 940 Punkten drei Spalten, also auf dem Desktop ab
 * etwa 1.200 Punkten Fensterbreite wie im Konzept, ab 680 zwei; schmaler passt der Wochenrhythmus
 * nicht in eine Spalte (ADR 0027).
 */
export type WidgetKey = 'main' | 'side' | 'rhythm' | 'balance' | 'upcoming' | 'levels';

export type ColumnCount = 1 | 2 | 3;

export function columnCountFor(width: number): ColumnCount {
  if (width >= 940) {
    return 3;
  }
  return width >= 680 ? 2 : 1;
}

/** Reihenfolge je Spalte; auf dem Smartphone wie im Prototyp, darunter die Stufen. */
export const HOME_COLUMNS: Readonly<Record<ColumnCount, readonly (readonly WidgetKey[])[]>> = {
  1: [['main', 'side', 'rhythm', 'balance', 'upcoming', 'levels']],
  2: [
    ['main', 'side', 'upcoming'],
    ['rhythm', 'balance', 'levels'],
  ],
  3: [
    ['main', 'side'],
    ['rhythm', 'balance'],
    ['upcoming', 'levels'],
  ],
};

/** Größte Breite des Inhalts je Spaltenzahl, damit Karten auf breiten Bildschirmen nicht zerfließen. */
export const HOME_MAX_WIDTH: Readonly<Record<ColumnCount, number>> = { 1: 640, 2: 980, 3: 1240 };
