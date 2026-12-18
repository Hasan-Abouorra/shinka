import type { Authenticator, ResolveCredentialsOptions } from '@powersync/common';
import { ApiProblem, type ApiClient } from './api';
import type { DeviceClock } from './clock';

export interface SyncCredentialsOptions {
  readonly api: ApiClient;
  readonly deviceId: () => string;
  /** Operationen, die noch auf den Upload warten; die API zählt sie für die Geräteverwaltung. */
  readonly pendingUploads: () => Promise<number>;
  readonly clock: DeviceClock;
  /** Gerät abgemeldet, Konto gesperrt oder unbekannt: Die App trennt und räumt auf (ADR 0012). */
  readonly onProblem?: (problem: ApiProblem) => void;
  readonly now?: () => number;
  /** So lange vor Ablauf holt das Gerät ein neues Token, damit die Verbindung nicht abreißt. */
  readonly refreshBeforeMs?: number;
}

/**
 * Sync-Tokens für PowerSync von der eigenen API (ADR 0002 und 0017). Das Token gilt nur kurz,
 * deshalb hält das Gerät es bis kurz vor Ablauf und holt dann ein neues. Jede Antwort bringt die
 * Serverzeit mit, an der die Uhr für Feldstempel ausgerichtet wird (ADR 0011).
 */
export function createSyncAuthenticator(options: SyncCredentialsOptions): Authenticator {
  const now = options.now ?? Date.now;
  const refreshBeforeMs = options.refreshBeforeMs ?? 60_000;
  let cached: { token: string; expiresAtMs: number } | null = null;

  return {
    async resolveCredentials({ abort }: ResolveCredentialsOptions): Promise<string> {
      if (cached !== null && cached.expiresAtMs - now() > refreshBeforeMs) {
        return cached.token;
      }
      try {
        const pendingUploads = await options.pendingUploads();
        const response = await options.api.syncToken({ deviceId: options.deviceId(), pendingUploads }, abort);
        options.clock.alignWithServer(response.serverTime, now());
        cached = { token: response.token, expiresAtMs: Date.parse(response.expiresAt) };
        return response.token;
      } catch (error) {
        if (error instanceof ApiProblem && (error.kind === 'device-revoked' || error.endsSession)) {
          options.onProblem?.(error);
        }
        throw error;
      }
    },
    invalidateCredentials(): void {
      cached = null;
    },
  };
}
