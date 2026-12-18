/**
 * Zeitstempel für die feldweise Konfliktlösung (E9, ADR 0011).
 *
 * Jedes Feld trägt einen Stempel aus hybrider logischer Uhr (HLC) und Geräte-ID.
 * Die HLC folgt der Wanduhr, zählt aber weiter, wenn die Uhr stehen bleibt oder
 * zurückspringt, und zieht nach, sobald das Gerät einen neueren Stempel gesehen hat.
 * So sortiert eine Änderung, die nach dem Lesen einer anderen entsteht, immer danach,
 * auch wenn die eigene Uhr nachgeht.
 *
 * Die Textform `WWWWWWWWWWWWWWW-CCCCC-<geräte-id>` ist so gebaut, dass der einfache
 * Textvergleich die Reihenfolge ergibt: Wanduhr in Millisekunden, dann Zähler,
 * dann Geräte-ID als Tie-Breaker. Damit ist das Ergebnis reproduzierbar.
 */

export type FieldStamp = string & { readonly __brand: 'FieldStamp' };

export interface ParsedStamp {
  readonly wallMs: number;
  readonly counter: number;
  readonly deviceId: string;
}

export interface HybridClock {
  readonly deviceId: string;
  readonly wallMs: number;
  readonly counter: number;
}

export const MAX_STAMP_COUNTER = 99_999;
/**
 * Liegt die Wanduhr eines Stempels weiter als diese Spanne nach der Serverzeit,
 * setzt der Server sie auf die Serverzeit (`StampClock` im Java-Backend). Ein Gerät
 * mit vorgehender Uhr kann so nicht auf Dauer gewinnen. Die App korrigiert ihre Uhr
 * vorher selbst mit der Serverzeit aus der Token-Antwort (ADR 0011).
 */
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

const STAMP_PATTERN = /^(\d{15})-(\d{5})-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const DEVICE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_WALL_MS = 999_999_999_999_999;

export function formatStamp(wallMs: number, counter: number, deviceId: string): FieldStamp {
  if (!Number.isInteger(wallMs) || wallMs < 0 || wallMs > MAX_WALL_MS) {
    throw new RangeError(`Wanduhr außerhalb des Bereichs: ${wallMs}`);
  }
  if (!Number.isInteger(counter) || counter < 0 || counter > MAX_STAMP_COUNTER) {
    throw new RangeError(`Zähler außerhalb des Bereichs: ${counter}`);
  }
  if (!DEVICE_PATTERN.test(deviceId)) {
    throw new TypeError(`Geräte-ID ist keine kleingeschriebene UUID: ${deviceId}`);
  }
  return `${String(wallMs).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}` as FieldStamp;
}

export function parseStamp(value: string): ParsedStamp | null {
  const match = STAMP_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  return { wallMs: Number(match[1]), counter: Number(match[2]), deviceId: match[3]! };
}

export function isStamp(value: unknown): value is FieldStamp {
  return typeof value === 'string' && STAMP_PATTERN.test(value);
}

/** Negativ, wenn `a` älter ist; der Textvergleich genügt wegen der festen Breite. */
export function compareStamps(a: FieldStamp, b: FieldStamp): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function createClock(deviceId: string): HybridClock {
  formatStamp(0, 0, deviceId);
  return { deviceId, wallMs: 0, counter: 0 };
}

/** Stempel für eine lokale Änderung; die Uhr läuft nie rückwärts. */
export function tick(clock: HybridClock, physicalNowMs: number): { clock: HybridClock; stamp: FieldStamp } {
  let wallMs = Math.max(clock.wallMs, Math.floor(physicalNowMs));
  let counter = wallMs === clock.wallMs ? clock.counter + 1 : 0;
  if (counter > MAX_STAMP_COUNTER) {
    wallMs += 1;
    counter = 0;
  }
  const next = { deviceId: clock.deviceId, wallMs, counter };
  return { clock: next, stamp: formatStamp(wallMs, counter, clock.deviceId) };
}

/** Zieht die Uhr nach einem empfangenen Stempel nach, damit spätere Änderungen danach sortieren. */
export function observe(clock: HybridClock, stamp: FieldStamp): HybridClock {
  const seen = parseStamp(stamp);
  if (seen === null) {
    throw new TypeError(`Kein Feldstempel: ${stamp}`);
  }
  const newer = seen.wallMs > clock.wallMs || (seen.wallMs === clock.wallMs && seen.counter > clock.counter);
  return newer ? { deviceId: clock.deviceId, wallMs: seen.wallMs, counter: seen.counter } : clock;
}

/**
 * Grenzfälle der Reihenfolge, aufsteigend sortiert: gleiche Zeit mit anderem Gerät,
 * zweistellige Zähler, Stellenwechsel der Wanduhr, Höchstwerte. Java prüft mit derselben
 * Liste, dass beide Seiten gleich sortieren (`contracts/generated/stamp-examples.properties`).
 */
export function stampOrderExamples(): FieldStamp[] {
  const low = '00000000-0000-7000-8000-000000000000';
  const phone = '0193a5b0-7c00-7000-8000-00000000d001';
  const laptop = '0193a5b0-7c00-7000-8000-00000000d002';
  const now = 1_796_749_200_000; // 2026-12-08T17:00:00Z
  return [
    formatStamp(0, 0, low),
    formatStamp(999_999_999_999, MAX_STAMP_COUNTER, laptop),
    formatStamp(1_000_000_000_000, 0, low),
    formatStamp(now, 0, phone),
    formatStamp(now, 0, laptop),
    formatStamp(now, 9, phone),
    formatStamp(now, 10, phone),
    formatStamp(now + 1, 0, low),
    formatStamp(999_999_999_999_999, MAX_STAMP_COUNTER, laptop),
  ].sort(compareStamps);
}

export function stampExamplesAsProperties(): string {
  return [
    '# Generiert aus packages/core/src/hlc.ts. Nicht von Hand ändern.',
    `sorted=${stampOrderExamples().join(',')}`,
    '',
  ].join('\n');
}
