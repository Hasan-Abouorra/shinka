import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiProblem, DeviceClock, createSyncAuthenticator, type SyncToken } from '../src';

const DEVICE = '0193a5b0-7c00-7000-8000-00000000d001';

function setup(responses: (SyncToken | ApiProblem)[]) {
  let now = Date.parse('2026-12-18T09:00:00Z');
  const requests: { deviceId: string; pendingUploads: number }[] = [];
  const api = Object.assign(Object.create(ApiClient.prototype) as ApiClient, {
    async syncToken(request: { deviceId: string; pendingUploads: number }) {
      requests.push(request);
      const next = responses.shift();
      if (next === undefined || next instanceof ApiProblem) {
        throw next ?? new Error('keine Antwort vorbereitet');
      }
      return next;
    },
  });
  const clock = new DeviceClock(DEVICE, () => now);
  const onProblem = vi.fn();
  const authenticator = createSyncAuthenticator({
    api,
    clock,
    deviceId: () => DEVICE,
    pendingUploads: async () => 3,
    onProblem,
    now: () => now,
  });
  return { authenticator, requests, clock, onProblem, advance: (ms: number) => (now += ms) };
}

const token = (name: string, expiresAt: string): SyncToken => ({ token: name, expiresAt, serverTime: '2026-12-18T09:00:30Z' });

describe('Sync-Tokens für PowerSync', () => {
  it('holt ein Token mit Geräte-ID und wartenden Uploads und richtet die Uhr an der Serverzeit aus', async () => {
    const { authenticator, requests, clock } = setup([token('t1', '2026-12-18T09:15:00Z')]);
    await expect(authenticator.resolveCredentials({})).resolves.toBe('t1');
    expect(requests).toEqual([{ deviceId: DEVICE, pendingUploads: 3 }]);
    expect(clock.offsetMs).toBe(30_000);
  });

  it('behält das Token bis kurz vor Ablauf und holt nach invalidateCredentials ein neues', async () => {
    const { authenticator, requests, advance } = setup([
      token('t1', '2026-12-18T09:15:00Z'),
      token('t2', '2026-12-18T09:30:00Z'),
      token('t3', '2026-12-18T09:45:00Z'),
    ]);
    await authenticator.resolveCredentials({});
    advance(10 * 60_000);
    await expect(authenticator.resolveCredentials({})).resolves.toBe('t1');
    advance(4 * 60_000 + 30_000);
    await expect(authenticator.resolveCredentials({})).resolves.toBe('t2');
    authenticator.invalidateCredentials?.();
    await expect(authenticator.resolveCredentials({})).resolves.toBe('t3');
    expect(requests).toHaveLength(3);
  });

  it('meldet abgemeldete Geräte und gesperrte Konten, aber keine vorübergehenden Fehler', async () => {
    const revoked = setup([new ApiProblem(409, '/probleme/geraet-abgemeldet')]);
    await expect(revoked.authenticator.resolveCredentials({})).rejects.toThrow(ApiProblem);
    expect(revoked.onProblem).toHaveBeenCalledWith(expect.objectContaining({ kind: 'device-revoked' }));

    const locked = setup([new ApiProblem(403, '/probleme/konto-gesperrt')]);
    await expect(locked.authenticator.resolveCredentials({})).rejects.toThrow(ApiProblem);
    expect(locked.onProblem).toHaveBeenCalledWith(expect.objectContaining({ kind: 'account-locked', endsSession: true }));

    const busy = setup([new ApiProblem(503, null)]);
    await expect(busy.authenticator.resolveCredentials({})).rejects.toThrow(ApiProblem);
    expect(busy.onProblem).not.toHaveBeenCalled();
  });
});
