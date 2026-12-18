import { createClock, isStamp, observe, tick, type FieldStamp, type HybridClock } from '@shinka/core';

/**
 * Die hybride Uhr eines Geräts für Feldstempel (ADR 0011).
 *
 * Sie läuft mit der Serverzeit aus der Token-Antwort, damit eine falsch gestellte Geräteuhr weder
 * dauerhaft gewinnt noch verliert, und zieht an den Stempeln einer Zeile nach, bevor das Gerät
 * die Zeile ändert. So sortiert eine Änderung, die nach dem Lesen einer anderen entsteht, immer
 * danach.
 */
export class DeviceClock {
  #clock: HybridClock;
  #offsetMs = 0;
  readonly #now: () => number;

  constructor(deviceId: string, now: () => number = Date.now) {
    this.#clock = createClock(deviceId);
    this.#now = now;
  }

  get deviceId(): string {
    return this.#clock.deviceId;
  }

  /** Abstand der Geräteuhr zur Serverzeit in Millisekunden, positiv, wenn der Server voraus ist. */
  get offsetMs(): number {
    return this.#offsetMs;
  }

  /** Gleicht die Uhr mit der Serverzeit aus der Antwort auf `POST /v1/sync/token` ab. */
  alignWithServer(serverTime: string, receivedAtMs: number = this.#now()): void {
    const server = Date.parse(serverTime);
    if (Number.isNaN(server)) {
      throw new TypeError(`Serverzeit ist kein Zeitpunkt: ${serverTime}`);
    }
    this.#offsetMs = server - receivedAtMs;
  }

  /** Zieht die Uhr an allen Stempeln einer Zeile nach; anderes in `field_versions` bleibt unbeachtet. */
  observe(fieldVersions: Readonly<Record<string, unknown>>): void {
    for (const value of Object.values(fieldVersions)) {
      if (isStamp(value)) {
        this.#clock = observe(this.#clock, value);
      }
    }
  }

  /** Stempel für die nächste lokale Änderung. */
  next(): FieldStamp {
    const { clock, stamp } = tick(this.#clock, this.#now() + this.#offsetMs);
    this.#clock = clock;
    return stamp;
  }
}
