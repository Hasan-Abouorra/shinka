import { getRandomValues } from 'expo-crypto';

/** Zufallsbytes auf iOS und Android; React Native hat kein Web Crypto. */
export function fillRandom(target: Uint8Array): void {
  getRandomValues(target);
}
