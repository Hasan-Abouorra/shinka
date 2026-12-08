/**
 * IDs nach RFC 9562, Version 7: 48 Bit Unix-Millisekunden, danach Zufall.
 *
 * Jede synchronisierte Zeile bekommt ihre ID auf dem Gerät. Ein Upload, der nach
 * einem Netzfehler wiederholt wird, trifft deshalb auf dieselbe ID und landet
 * genau einmal (Anforderung R1, ADR 0005).
 */

declare const brand: unique symbol;

/** Eine UUIDv7, getrennt nach Art, damit eine Ereignis-ID nie als Nutzer-ID durchgeht. */
export type Uuid<Kind extends string> = string & { readonly [brand]: Kind };

export type UserId = Uuid<'user'>;
export type EventId = Uuid<'event'>;
export type EntityId = Uuid<'entity'>;

/**
 * Zeit- und Zufallsquelle. Der Kern kennt keine Plattform: Die App liefert
 * `crypto.getRandomValues` aus Expo, Tests liefern eine feste Quelle.
 */
export interface UuidSource {
  /** Millisekunden seit 1970-01-01T00:00:00Z. */
  now(): number;
  /** Füllt `target` mit kryptografisch sicheren Zufallsbytes. */
  randomBytes(target: Uint8Array): void;
}

const MAX_TIMESTAMP = 2 ** 48 - 1;
const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function createUuidV7<Kind extends string>(source: UuidSource): Uuid<Kind> {
  const timestamp = source.now();
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > MAX_TIMESTAMP) {
    throw new RangeError(`Zeitstempel außerhalb von UUIDv7: ${timestamp}`);
  }

  const bytes = new Uint8Array(16);
  source.randomBytes(bytes.subarray(6));

  let rest = timestamp;
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // Version 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // Variante 10xx

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as Uuid<Kind>;
}

export function isUuidV7(value: string): boolean {
  return UUID_V7_PATTERN.test(value);
}

/** Liest den Zeitstempel aus einer UUIDv7, etwa für Diagnosen. */
export function timestampOfUuidV7(value: string): number {
  if (!isUuidV7(value)) {
    throw new TypeError(`Keine UUIDv7: ${value}`);
  }
  return Number.parseInt(value.slice(0, 8) + value.slice(9, 13), 16);
}

/** Prüft eine ID aus fremder Quelle und gibt sie typisiert zurück. */
export function asUuid<Kind extends string>(value: string): Uuid<Kind> {
  if (!isUuidV7(value)) {
    throw new TypeError(`Keine UUIDv7: ${value}`);
  }
  return value as Uuid<Kind>;
}
