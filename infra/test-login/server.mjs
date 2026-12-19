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
 * - Anmeldung per E-Mail-Code wie bei Supabase Auth (ADR 0019): `POST /auth/v1/otp` merkt sich einen
 *   Code, `POST /auth/v1/verify` tauscht ihn gegen eine Sitzung, `POST /auth/v1/token` erneuert sie mit
 *   dem Refresh-Token, `POST /auth/v1/logout` beendet sie. Statt einer E-Mail liefert
 *   `GET /test/codes/<adresse>` den letzten Code, nur für die Tests.
 *
 * Start: TEST_LOGIN_PORT=6061 TEST_LOGIN_PUBLIC_URL=http://localhost:6061 TEST_LOGIN_SECRET=... node infra/test-login/server.mjs
 */
import { createHash, generateKeyPairSync, randomBytes, randomInt, randomUUID, sign } from 'node:crypto';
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
/** Letzter Code je E-Mail-Adresse und gültige Refresh-Tokens mit ihrer Kennung und Adresse. */
const codes = new Map();
const refreshTokens = new Map();
/** Beendete Sitzungen, damit Tests prüfen können, dass die App sich abgemeldet hat. */
const logouts = [];

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Eine UUID aus dem Namen, damit dieselbe Person bei jeder Anmeldung dieselbe Kennung hat. */
function subjectOf(name) {
  const hex = createHash('sha256').update(`shinka-test:${name}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function accessToken(subject, email) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url({ alg: 'ES256', kid, typ: 'JWT' });
  const claims = base64url({
    iss: issuer,
    aud: 'authenticated',
    sub: subject,
    role: 'authenticated',
    iat: now,
    exp: now + lifetimeSeconds,
    ...(email === undefined ? {} : { email }),
  });
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${header}.${claims}.${signature.toString('base64url')}`;
}

function send(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, authorization, apikey, x-client-info, x-supabase-api-version',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    // Wie Supabase Auth: Ab dieser Version liest auth-js den Fehlercode aus `code`.
    'access-control-expose-headers': 'x-supabase-api-version',
    'x-supabase-api-version': '2024-01-01',
  });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

/** Eine Sitzung in der Form, die `@supabase/auth-js` von Supabase Auth erwartet. */
function session(email) {
  const id = subjectOf(`email:${email}`);
  known.add(id);
  const refresh = randomBytes(16).toString('hex');
  refreshTokens.set(refresh, email);
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: accessToken(id, email),
    token_type: 'bearer',
    expires_in: lifetimeSeconds,
    expires_at: now + lifetimeSeconds,
    refresh_token: refresh,
    user: { id, aud: 'authenticated', role: 'authenticated', email, app_metadata: { provider: 'email' }, user_metadata: {} },
  };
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
    if (request.method === 'POST' && url.pathname === '/auth/v1/otp') {
      const { email } = await readJson(request);
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return send(response, 400, { code: 'email_address_invalid', msg: 'Ungültige E-Mail-Adresse' });
      }
      codes.set(email, String(randomInt(0, 1_000_000)).padStart(6, '0'));
      return send(response, 200, {});
    }
    if (request.method === 'POST' && url.pathname === '/auth/v1/verify') {
      const { email, token, type } = await readJson(request);
      if (type !== 'email' || typeof email !== 'string' || codes.get(email) !== token) {
        return send(response, 403, { code: 'otp_expired', msg: 'Token has expired or is invalid' });
      }
      codes.delete(email);
      return send(response, 200, session(email));
    }
    if (request.method === 'POST' && url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const { refresh_token: refresh } = await readJson(request);
      const email = refreshTokens.get(refresh);
      if (email === undefined) {
        return send(response, 400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      }
      refreshTokens.delete(refresh);
      return send(response, 200, session(email));
    }
    if (request.method === 'POST' && url.pathname === '/auth/v1/logout') {
      logouts.push({ at: new Date().toISOString(), scope: url.searchParams.get('scope') ?? 'global' });
      return send(response, 204);
    }
    const lastCode = /^\/test\/codes\/(.+)$/.exec(url.pathname);
    if (request.method === 'GET' && lastCode !== null) {
      const code = codes.get(decodeURIComponent(lastCode[1]));
      return code === undefined ? send(response, 404, { message: 'Kein Code' }) : send(response, 200, { code });
    }
    if (request.method === 'GET' && url.pathname === '/test/logouts') {
      return send(response, 200, logouts);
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
