#!/usr/bin/env node
/**
 * Test-Anmeldedienst für Entwicklung und automatische Tests (ADR 0018), nie für den Betrieb.
 *
 * Er spielt die beiden Seiten von Supabase, die App und API brauchen:
 * - `POST /token` mit `{ "subject": "<name>" }` stellt ein Zugangstoken aus, wie es Supabase nach einer
 *   Anmeldung ausstellt: ES256, Aussteller `<öffentliche URL>/auth/v1`, Zielgruppe `authenticated`.
 *   Derselbe Name ergibt immer dieselbe Kennung.
 * - `/auth/v1/.well-known/jwks.json` liefert den öffentlichen Schlüssel für die API.
 * - `GET` und `DELETE` auf `/auth/v1/admin/users/<kennung>` beantworten die Verwaltungsaufrufe der API
 *   (`SupabaseAdmin`), geschützt mit dem geheimen Schlüssel aus `TEST_LOGIN_SECRET`.
 *
 * Start: TEST_LOGIN_PORT=6061 TEST_LOGIN_PUBLIC_URL=http://localhost:6061 TEST_LOGIN_SECRET=... node infra/test-login/server.mjs
 */
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';

const port = Number(process.env.TEST_LOGIN_PORT ?? 6061);
const publicUrl = (process.env.TEST_LOGIN_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/, '');
const secret = process.env.TEST_LOGIN_SECRET;
if (!secret) {
  console.error('TEST_LOGIN_SECRET fehlt; die API sendet ihn als apikey.');
  process.exit(1);
}
const issuer = `${publicUrl}/auth/v1`;
const lifetimeSeconds = Number(process.env.TEST_LOGIN_TOKEN_SECONDS ?? 12 * 60 * 60);

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const kid = randomUUID();
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }] };
/** Kennungen, die eine Anmeldung hatten und noch nicht gelöscht sind. */
const known = new Set();

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Eine UUID aus dem Namen, damit dieselbe Person bei jeder Anmeldung dieselbe Kennung hat. */
function subjectOf(name) {
  const hex = createHash('sha256').update(`shinka-test:${name}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function accessToken(subject) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url({ alg: 'ES256', kid, typ: 'JWT' });
  const claims = base64url({ iss: issuer, aud: 'authenticated', sub: subject, role: 'authenticated', iat: now, exp: now + lifetimeSeconds });
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${header}.${claims}.${signature.toString('base64url')}`;
}

function send(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
  });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

async function readJson(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
  }
  return text === '' ? {} : JSON.parse(text);
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', publicUrl);
  try {
    if (request.method === 'OPTIONS') {
      return send(response, 204);
    }
    if (request.method === 'GET' && url.pathname === '/auth/v1/.well-known/jwks.json') {
      return send(response, 200, jwks);
    }
    if (request.method === 'POST' && url.pathname === '/token') {
      const { subject } = await readJson(request);
      if (typeof subject !== 'string' || !/^[a-z0-9._-]{1,40}$/i.test(subject)) {
        return send(response, 400, { error: 'subject: 1 bis 40 Zeichen aus Buchstaben, Ziffern, . _ -' });
      }
      const id = subjectOf(subject.toLowerCase());
      known.add(id);
      return send(response, 200, { access_token: accessToken(id), token_type: 'bearer', expires_in: lifetimeSeconds });
    }
    const admin = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (admin !== null) {
      if (request.headers.apikey !== secret) {
        return send(response, 401, { message: 'apikey fehlt oder ist falsch' });
      }
      const id = admin[1];
      if (request.method === 'GET') {
        return known.has(id) ? send(response, 200, { id }) : send(response, 404, { message: 'User not found' });
      }
      if (request.method === 'DELETE') {
        return known.delete(id) ? send(response, 200, {}) : send(response, 404, { message: 'User not found' });
      }
    }
    return send(response, 404, { message: 'Unbekannter Pfad' });
  } catch (error) {
    return send(response, 400, { message: error instanceof Error ? error.message : String(error) });
  }
}).listen(port, () => console.log(`Test-Anmeldedienst auf ${publicUrl}, Aussteller ${issuer}`));
