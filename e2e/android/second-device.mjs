#!/usr/bin/env node
/**
 * Ein zweites Gerät desselben Kontos, nur über die echte API: meldet sich beim Test-Anmeldedienst
 * an, registriert ein Gerät über ein Sync-Token und lädt eine Quest hoch. PowerSync bringt sie
 * danach auf das Android-Gerät. Aufruf: node e2e/android/second-device.mjs <konto> <titel>
 */
import { randomBytes } from 'node:crypto';

const [account, title] = process.argv.slice(2);
const API = process.env.E2E_API_URL ?? 'http://localhost:8080';
const LOGIN = process.env.E2E_LOGIN_URL ?? 'http://localhost:6061';

/** UUIDv7, wie die API sie für IDs verlangt (ADR 0005). */
function uuidV7() {
  const bytes = randomBytes(16);
  const time = BigInt(Date.now());
  for (let index = 0; index < 6; index += 1) {
    bytes[index] = Number((time >> BigInt(8 * (5 - index))) & 0xffn);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function call(url, token, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

const login = await fetch(`${LOGIN}/token`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ subject: account }),
});
const { access_token: token } = await login.json();
const { userId } = await call(`${API}/v1/account`, token);
const deviceId = uuidV7();
await call(`${API}/v1/sync/token`, token, { deviceId, pendingUploads: 1 });
const now = new Date().toISOString();
const stamp = `${String(Date.now()).padStart(15, '0')}-00000-${deviceId}`;
const { results } = await call(`${API}/v1/sync/upload`, token, {
  deviceId,
  operations: [
    {
      op: 'PUT',
      table: 'quests',
      id: uuidV7(),
      data: {
        user_id: userId,
        title,
        lens: 'general',
        status: 'open',
        payload: { v: 1 },
        payload_version: 1,
        field_versions: { '*': stamp },
        created_at: now,
        updated_at: now,
      },
    },
  ],
});
if (results[0]?.status !== 'APPLIED') {
  throw new Error(`Upload des zweiten Geräts: ${JSON.stringify(results)}`);
}
console.log(`Zweites Gerät hat „${title}“ für Konto ${userId} hochgeladen`);
