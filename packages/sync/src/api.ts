import type { UploadOperationType, UploadStatus } from '@shinka/core';

/**
 * Was eine Antwort der API für das Gerät bedeutet (sync/README.md, ADR 0012 und 0017):
 * - `device-revoked`: `409`, das Gerät ist abgemeldet oder nach 180 Tagen ohne Kontakt abgelaufen.
 * - `account-locked`: `403` mit `/probleme/konto-gesperrt`, eine Löschanfrage liegt vor.
 * - `account-unknown`: `401` mit `/probleme/anmeldung-unbekannt`, das Konto gibt es nicht mehr.
 * - `unauthorized`: anderes `401`, meist ein abgelaufenes Zugangstoken.
 * - `unavailable`: `503`, ein neuer Versuch später kann gelingen.
 */
export type ProblemKind =
  | 'device-revoked'
  | 'account-locked'
  | 'account-unknown'
  | 'unauthorized'
  | 'unavailable'
  | 'invalid-request'
  | 'other';

export class ApiProblem extends Error {
  readonly status: number;
  readonly kind: ProblemKind;
  readonly type: string | null;

  constructor(status: number, type: string | null) {
    super(`Die API antwortet ${status}${type === null ? '' : ` (${type})`}`);
    this.name = 'ApiProblem';
    this.status = status;
    this.type = type;
    this.kind = kindOf(status, type);
  }

  /** Bei gesperrtem oder unbekanntem Konto meldet sich die App ab. */
  get endsSession(): boolean {
    return this.kind === 'account-locked' || this.kind === 'account-unknown';
  }
}

function kindOf(status: number, type: string | null): ProblemKind {
  if (status === 409) {
    return 'device-revoked';
  }
  if (status === 403 && type === '/probleme/konto-gesperrt') {
    return 'account-locked';
  }
  if (status === 401) {
    return type === '/probleme/anmeldung-unbekannt' ? 'account-unknown' : 'unauthorized';
  }
  if (status === 503) {
    return 'unavailable';
  }
  return status === 400 ? 'invalid-request' : 'other';
}

export interface Account {
  readonly userId: string;
  readonly status: 'active' | 'deletion_requested';
}

export interface SyncToken {
  readonly token: string;
  readonly expiresAt: string;
  readonly serverTime: string;
}

export interface UploadOperation {
  readonly op: UploadOperationType;
  readonly table: string;
  readonly id: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface UploadResult {
  readonly id: string;
  readonly status: UploadStatus;
  readonly reason?: string;
}

/** Ein eigenes Gerät, wie die Geräteverwaltung es zeigt (ADR 0017, Punkte 5 bis 7). */
export interface DeviceStatus {
  readonly deviceId: string;
  readonly state: 'ACTIVE' | 'EXPIRING' | 'REVOKED';
  readonly lastSeenAt: string;
  /** Fehlt bei abgemeldeten Geräten; 180 Tage nach dem letzten Kontakt. */
  readonly expiresAt?: string;
  /** Nur bei abgemeldeten Geräten. */
  readonly revokeReason?: 'SIGNED_OUT' | 'REMOVED' | 'INACTIVE' | 'ACCOUNT_DELETED';
}

/**
 * Ausgang einer Kontolöschung (ADR 0017, Punkt 11): `deleted` heißt endgültig gelöscht, auch wenn die API
 * mit `404` sagt, dass es das Konto nicht mehr gibt; `deletion_requested` heißt gesperrt, der Server
 * wiederholt die Löschung.
 */
export type AccountDeletion = 'deleted' | 'deletion_requested';

export interface ApiClientOptions {
  /** Basis-URL der API, etwa `https://api.example.org`. */
  readonly baseUrl: string;
  /** Zugangstoken des Anmeldedienstes für jede Anfrage. */
  readonly accessToken: () => Promise<string>;
  readonly fetch?: typeof fetch;
}

/** Die Endpunkte der eigenen API, die das Gerät für Konto und Synchronisierung braucht. */
export class ApiClient {
  readonly #baseUrl: string;
  readonly #accessToken: () => Promise<string>;
  readonly #fetch: typeof fetch;

  constructor(options: ApiClientOptions) {
    this.#baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.#accessToken = options.accessToken;
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** Legt beim ersten Mal das Konto an; danach liefert es dasselbe Konto (ADR 0017). */
  createAccount(signal?: AbortSignal): Promise<Account> {
    return this.#post<Account>('/v1/account', undefined, signal);
  }

  syncToken(request: { deviceId: string; pendingUploads: number }, signal?: AbortSignal): Promise<SyncToken> {
    return this.#post<SyncToken>('/v1/sync/token', request, signal);
  }

  async upload(
    request: { deviceId: string; operations: readonly UploadOperation[] },
    signal?: AbortSignal,
  ): Promise<readonly UploadResult[]> {
    const response = await this.#post<{ results: UploadResult[] }>('/v1/sync/upload', request, signal);
    return response.results;
  }

  /**
   * Meldet dieses Gerät beim Server ab, damit er keine Löschvermerke mehr dafür festhält
   * (ADR 0012 und 0015). Wiederholungen ändern nichts.
   */
  async signOutDevice(deviceId: string, signal?: AbortSignal): Promise<void> {
    await this.#post<undefined>(`/v1/devices/${encodeURIComponent(deviceId)}/sign-out`, undefined, signal);
  }

  /** Eigene Geräte mit Zustand und Ablauf, auch abgemeldete (ADR 0017, Punkt 5). */
  async listDevices(signal?: AbortSignal): Promise<readonly DeviceStatus[]> {
    return (await (await this.#send('GET', '/v1/devices', undefined, signal)).json()) as DeviceStatus[];
  }

  /** Entfernt ein anderes eigenes Gerät, etwa ein verlorenes; Wiederholungen ändern nichts. */
  async removeDevice(deviceId: string, signal?: AbortSignal): Promise<void> {
    await this.#send('DELETE', `/v1/devices/${encodeURIComponent(deviceId)}`, undefined, signal);
  }

  /** Alle eigenen Daten als Text einer JSON-Datei (ADR 0017, Punkt 8). */
  async exportAccount(signal?: AbortSignal): Promise<string> {
    return (await this.#send('GET', '/v1/account/export', undefined, signal)).text();
  }

  /**
   * Vokabeln als Text einer CSV-Datei (ADR 0017, Punkt 9), ohne die Byte-Reihenfolge-Marke am Anfang: Ob
   * `text()` sie entfernt, hängt von der Umgebung ab. Beim Sichern setzt die App sie wieder davor.
   */
  async exportVocabulary(signal?: AbortSignal): Promise<string> {
    return (await (await this.#send('GET', '/v1/account/export/vocabulary', undefined, signal)).text()).replace(/^\uFEFF/, '');
  }

  /**
   * Löscht das Konto mit allen Daten, ohne Frist und ohne Widerruf (ADR 0017, Punkt 11). Gibt es das Konto
   * schon nicht mehr (`404`), gilt es ebenfalls als gelöscht.
   */
  async deleteAccount(signal?: AbortSignal): Promise<AccountDeletion> {
    let response: Response;
    try {
      response = await this.#send('DELETE', '/v1/account', undefined, signal);
    } catch (thrown) {
      if (thrown instanceof ApiProblem && thrown.status === 404) {
        return 'deleted';
      }
      throw thrown;
    }
    const { status } = (await response.json()) as { status?: unknown };
    return status === 'deletion_requested' ? 'deletion_requested' : 'deleted';
  }

  async #post<T>(path: string, body: unknown, signal: AbortSignal | undefined): Promise<T> {
    const response = await this.#send('POST', path, body, signal);
    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  async #send(method: 'GET' | 'POST' | 'DELETE', path: string, body: unknown, signal: AbortSignal | undefined): Promise<Response> {
    const headers: Record<string, string> = { authorization: `Bearer ${await this.#accessToken()}` };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    const response = await this.#fetch(`${this.#baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
      signal: signal ?? null,
    });
    if (!response.ok) {
      throw new ApiProblem(response.status, await problemType(response));
    }
    return response;
  }
}

async function problemType(response: Response): Promise<string | null> {
  try {
    const problem = (await response.json()) as { type?: unknown };
    return typeof problem.type === 'string' ? problem.type : null;
  } catch {
    return null;
  }
}
