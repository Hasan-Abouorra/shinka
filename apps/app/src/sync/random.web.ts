/** Zufallsbytes im Browser; verlangt eine sichere Herkunft (ADR 0018). */
export function fillRandom(target: Uint8Array): void {
  globalThis.crypto.getRandomValues(target as Uint8Array<ArrayBuffer>);
}
