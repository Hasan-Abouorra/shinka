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
});
