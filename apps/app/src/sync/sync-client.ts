import type { CommonPowerSyncDatabase } from '@powersync/common';
import { createUuidV7, type UuidSource } from '@shinka/core';
import {
  ApiClient,
  DeviceClock,
  createLocalWriter,
  createSyncAuthenticator,
  createUploader,
  type ApiProblem,
  type LocalWriter,
  type UploadResult,
} from '@shinka/sync';
import type { SyncConfig } from './config';
import { openDatabase } from './open-database';
import { deviceStorage } from './storage';
import { testLogin } from './test-login';

const DEVICE_KEY = 'shinka.device-id';
const SESSION_KEY = 'shinka.auth-session';

const uuidSource: UuidSource = {
  now: () => Date.now(),
  randomBytes: (target) => {
    globalThis.crypto.getRandomValues(target as Uint8Array<ArrayBuffer>);
  },
};

export interface Session {
  /** Name beim Test-Anmeldedienst; im Betrieb die Anmeldung bei Supabase. */
  readonly name: string;
  readonly accessToken: string;
  /** Eigene Nutzer-ID aus `POST /v1/account`, nie die Kennung des Anmeldedienstes. */
  readonly userId: string;
}

/** Geräte-ID, beim ersten Start erzeugt und danach behalten (ADR 0012, `device-id`). */
export function deviceId(): string {
  let id = deviceStorage.get(DEVICE_KEY);
  if (id === null) {
    id = createUuidV7(uuidSource);
    deviceStorage.set(DEVICE_KEY, id);
  }
  return id;
}

export function storedSession(): Session | null {
  const text = deviceStorage.get(SESSION_KEY);
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text) as Session;
  } catch {
    deviceStorage.remove(SESSION_KEY);
    return null;
  }
}

/** Meldet sich beim Test-Anmeldedienst an und legt das Konto an oder findet es (ADR 0017). */
export async function signInForTest(config: SyncConfig, name: string): Promise<Session> {
  if (config.testLoginUrl === null) {
    throw new Error('Kein Test-Anmeldedienst konfiguriert');
  }
  const accessToken = await testLogin(config.testLoginUrl, name);
  const api = new ApiClient({ baseUrl: config.apiUrl, accessToken: async () => accessToken });
  const account = await api.createAccount();
  const session: Session = { name, accessToken, userId: account.userId };
  deviceStorage.set(SESSION_KEY, JSON.stringify(session));
  return session;
}

export interface SyncEvents {
  /** Gerät abgemeldet, Konto gesperrt oder unbekannt (ADR 0012 und 0017). */
  readonly onProblem: (problem: ApiProblem) => void;
  /** Vom Server abgelehnte Operationen; er hat sie in `upload_errors` vermerkt. */
  readonly onRejected: (results: readonly UploadResult[]) => void;
}

/**
 * Verbindet die lokale Datenbank eines Kontos mit PowerSync und der eigenen API (ADR 0018):
 * Sync-Tokens holt sie von der API, Änderungen schreibt sie mit Feldstempeln und lädt sie über
 * die API hoch. Probleme mit Gerät oder Konto meldet sie der Ansicht.
 */
export class SyncClient {
  readonly database: CommonPowerSyncDatabase;
  readonly writer: LocalWriter;
  readonly deviceId: string;
  readonly session: Session;
  readonly #connect: () => Promise<void>;

  constructor(config: SyncConfig, session: Session, { onProblem, onRejected }: SyncEvents) {
    this.session = session;
    this.deviceId = deviceId();
    this.database = openDatabase(session.userId);
    const clock = new DeviceClock(this.deviceId);
    const api = new ApiClient({ baseUrl: config.apiUrl, accessToken: async () => session.accessToken });
    this.writer = createLocalWriter({
      database: this.database,
      clock,
      userId: session.userId,
      newId: () => createUuidV7(uuidSource),
    });
    const authenticator = createSyncAuthenticator({
      api,
      clock,
      deviceId: () => this.deviceId,
      pendingUploads: async () => (await this.database.getUploadQueueStats()).count,
      onProblem,
    });
    const upload = createUploader({
      api,
      deviceId: () => this.deviceId,
      onProblem,
      onRejected,
    });
    this.#connect = () =>
      this.database.connect({
        powerSyncEndpoint: config.powerSyncUrl,
        authenticator,
        upload,
        // Kurze Abstände, damit ein Gerät nach einer Funkpause schnell wieder abgleicht.
        retryDelayMs: 2_000,
        crudUploadThrottleMs: 200,
      });
  }

  connect(): Promise<void> {
    return this.#connect();
  }

  /** Trennt und schließt; die Daten bleiben für den nächsten Start. */
  async close(): Promise<void> {
    await this.database.disconnect();
    await this.database.close();
  }

  /**
   * Abmelden: trennt, löscht die lokale Datenbank samt Upload-Queue und die Sitzung. Den
   * vollständigen Ablauf mit Rettungspaket und allen Einträgen aus LOCAL_DATA bringt Teil 2.
   */
  async signOut(): Promise<void> {
    await this.database.disconnectAndClear();
    await this.database.close();
    deviceStorage.remove(SESSION_KEY);
  }
}
