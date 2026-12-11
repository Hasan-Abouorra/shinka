#!/usr/bin/env node
/**
 * Erzeugt einen Signaturschlüssel für die Sync-Tokens (ADR 0002, ADR 0017): EC P-256 für ES256,
 * mit zufälliger kid, als JWK mit privatem Teil. Der Wert gehört in die Umgebungsvariable
 * SHINKA_SYNC_SIGNING_KEY und nie in eine Datei im Repository. PowerSync liest nur den öffentlichen
 * Teil aus /.well-known/jwks.json.
 *
 * Aufruf: node tools/generate-sync-key.mjs
 */
import { generateKeyPairSync, randomUUID } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = privateKey.export({ format: 'jwk' });
console.log(JSON.stringify({ ...jwk, kid: randomUUID(), alg: 'ES256', use: 'sig' }));
