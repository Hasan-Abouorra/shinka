import { describe, expect, it } from 'vitest';
import { ApiClient, ApiProblem } from '../src';

function client(status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}) {
  return new ApiClient({
    baseUrl: 'https://api.test/',
    accessToken: async () => 'zugang',
    fetch: async (url, init) => {
      seen.url = String(url);
      seen.init = init;
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    },
  });
}

describe('API-Client', () => {
  it('schickt das Zugangstoken mit und liest die Antwort', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const results = await client(200, { results: [{ id: 'a', status: 'APPLIED' }] }, seen).upload({ deviceId: 'd', operations: [] });
    expect(results).toEqual([{ id: 'a', status: 'APPLIED' }]);
    expect(seen.url).toBe('https://api.test/v1/sync/upload');
    expect((seen.init?.headers as Record<string, string>).authorization).toBe('Bearer zugang');
  });

  it('ordnet Antworten der API ihrer Bedeutung für das Gerät zu', async () => {
    const cases: [number, string | null, string, boolean][] = [
      [409, '/probleme/geraet-abgemeldet', 'device-revoked', false],
      [403, '/probleme/konto-gesperrt', 'account-locked', true],
      [401, '/probleme/anmeldung-unbekannt', 'account-unknown', true],
      [401, null, 'unauthorized', false],
      [503, null, 'unavailable', false],
      [400, '/probleme/anfrage-ungueltig', 'invalid-request', false],
    ];
    for (const [status, type, kind, endsSession] of cases) {
      const error = await client(status, type === null ? {} : { type }).createAccount().catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(ApiProblem);
      expect({ kind: (error as ApiProblem).kind, endsSession: (error as ApiProblem).endsSession }).toEqual({ kind, endsSession });
    }
  });

  it('meldet ein Gerät beim Server ab und erwartet dafür keine Antwort mit Inhalt', async () => {
    let seen: { url: string; method: string | undefined } | null = null;
    const api = new ApiClient({
      baseUrl: 'https://api.test',
      accessToken: async () => 'zugang',
      fetch: async (url, init) => {
        seen = { url: String(url), method: init?.method };
        return new Response(null, { status: 204 });
      },
    });
    await expect(api.signOutDevice('0193a5b0-7c00-7000-8000-00000000d001')).resolves.toBeUndefined();
    expect(seen).toEqual({ url: 'https://api.test/v1/devices/0193a5b0-7c00-7000-8000-00000000d001/sign-out', method: 'POST' });
    await expect(client(409, { type: '/probleme/geraet-abgemeldet' }).signOutDevice('d')).rejects.toBeInstanceOf(ApiProblem);
  });

  it('liest die eigenen Geräte und entfernt ein anderes mit DELETE', async () => {
    const devices = [{ deviceId: 'd1', state: 'ACTIVE', lastSeenAt: '2026-12-25T08:00:00Z', expiresAt: '2027-06-23T08:00:00Z' }];
    const seen: { url?: string; init?: RequestInit } = {};
    await expect(client(200, devices, seen).listDevices()).resolves.toEqual(devices);
    expect({ url: seen.url, method: seen.init?.method }).toEqual({ url: 'https://api.test/v1/devices', method: 'GET' });
    expect(seen.init?.body).toBeNull();

    let removed: { url: string; method: string | undefined } | null = null;
    const api = new ApiClient({
      baseUrl: 'https://api.test',
      accessToken: async () => 'zugang',
      fetch: async (url, init) => {
        removed = { url: String(url), method: init?.method };
        return new Response(null, { status: 204 });
      },
    });
    await expect(api.removeDevice('0193a5b0-7c00-7000-8000-00000000d002')).resolves.toBeUndefined();
    expect(removed).toEqual({ url: 'https://api.test/v1/devices/0193a5b0-7c00-7000-8000-00000000d002', method: 'DELETE' });
    await expect(client(404, { type: '/probleme/geraet-unbekannt' }).removeDevice('d')).rejects.toBeInstanceOf(ApiProblem);
  });

  it('liefert den Export als Text, damit die App ihn unverändert als Datei sichert', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const text = await client(200, { format: 'shinka-export', tables: { quests: [] } }, seen).exportAccount();
    expect(JSON.parse(text)).toEqual({ format: 'shinka-export', tables: { quests: [] } });
    expect({ url: seen.url, method: seen.init?.method }).toEqual({ url: 'https://api.test/v1/account/export', method: 'GET' });

    const csv = new ApiClient({
      baseUrl: 'https://api.test',
      accessToken: async () => 'zugang',
      fetch: async (url) => {
        expect(String(url)).toBe('https://api.test/v1/account/export/vocabulary');
        return new Response('\uFEFFlanguage,code,word,meaning,tags\r\n', { status: 200, headers: { 'content-type': 'text/csv' } });
      },
    });
    await expect(csv.exportVocabulary()).resolves.toBe('language,code,word,meaning,tags\r\n');
    await expect(client(403, { type: '/probleme/konto-gesperrt' }).exportAccount()).rejects.toMatchObject({ kind: 'account-locked' });
  });

  it('löscht das Konto; 404 heißt ebenfalls gelöscht, gesperrt bleibt gesperrt', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    await expect(client(202, { status: 'deleted', requestedAt: '2026-12-25T09:00:00Z' }, seen).deleteAccount()).resolves.toBe('deleted');
    expect({ url: seen.url, method: seen.init?.method }).toEqual({ url: 'https://api.test/v1/account', method: 'DELETE' });
    await expect(client(202, { status: 'deletion_requested', requestedAt: '2026-12-25T09:00:00Z' }).deleteAccount()).resolves.toBe(
      'deletion_requested',
    );
    await expect(client(404, { type: '/probleme/kein-konto' }).deleteAccount()).resolves.toBe('deleted');
    await expect(client(503, {}).deleteAccount()).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(client(401, { type: '/probleme/anmeldung-unbekannt' }).deleteAccount()).rejects.toMatchObject({ kind: 'account-unknown' });
  });
});
