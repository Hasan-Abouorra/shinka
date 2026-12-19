/** Text als UTF-8-Bytes und zurück; TextEncoder und TextDecoder stellt Expo bereit. */
export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function utf8Text(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}
