import type { CommonPowerSyncDatabase } from '@powersync/common';
import { createUuidV7, type UuidSource } from '@shinka/core';
import {
  ApiClient,
  DeviceClock,
  STORAGE_KEYS,
  applyChangeSet,
  claimLocalData,
  createChangeSet,
  createLocalWriter,
  createSyncAuthenticator,
  createUploader,
  readUnsentChanges,
  rescueAndWipe,
  resumePendingWipe,
  signOutAndWipe,
  waitForUploads,
  type ApiProblem,
  type ApplyReport,
  type ChangeSet,
  type LocalDataAdapters,
  type LocalWriter,
  type RevokedReport,
  type SignOutReport,
  type UploadResult,
} from '@shinka/sync';
import type { SyncConfig } from './config';
import { localDataAdapters } from './local-data';
import { openDatabase } from './open-database';
import { fillRandom } from './random';
import { rescueStore } from './rescue';
import { takeRestartNotice } from './restart';
import { deviceStorage, keyValueStore } from './storage';
import { testLogin } from './test-login';

const uuidSource: UuidSource = {
  now: () => Date.now(),
  randomBytes: fillRandom,
};

export interface Session {
  /** Name beim Test-Anmeldedienst; im Betrieb die Anmeldung bei Supabase. */
  readonly name: string;
  readonly accessToken: string;
  /** Eigene Nutzer-ID aus `POST /v1/account`, nie die Kennung des Anmeldedienstes. */
  readonly userId: string;
}

/**
 * Geräte-ID, beim ersten Start erzeugt und behalten, bis Abmelden, Kontowechsel oder eine
 * Abmeldung durch den Server sie löscht (ADR 0012, `device-id`).
 */
export function deviceId(): string {
  let id = deviceStorage.get(STORAGE_KEYS.deviceId);
  if (id === null) {
    id = createUuidV7(uuidSource);
    deviceStorage.set(STORAGE_KEYS.deviceId, id);
  }
  return id;
}

export function storedSession(): Session | null {
  const text = deviceStorage.get(STORAGE_KEYS.authSession);
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text) as Session;
  } catch {
    deviceStorage.remove(STORAGE_KEYS.authSession);
    return null;
  }
}

/** Ohne geöffnete Datenbank: für das Fortsetzen eines Löschens und die Prüfung beim Start. */
const closedLocalData = (): LocalDataAdapters => localDataAdapters(() => null);

export interface Start {
  readonly session: Session | null;
  /** Hinweis für die Anmeldung, etwa nach einer Abmeldung durch den Server. */
  readonly notice: string | null;
}

/**
 * Beim Start, bevor die App etwas öffnet (ADR 0012): Ein abgebrochenes Löschen läuft zu Ende,
 * und lokale Daten eines anderen Kontos verschwinden. Liefert die Sitzung, die dann noch gilt.
 */
export async function prepareStart(): Promise<Start> {
  let notice = takeRestartNotice();
  const resumed = await resumePendingWipe({ adapters: closedLocalData(), store: keyValueStore });
  if (resumed !== null && resumed.erase.failed.length > 0) {
    notice = 'Einige lokale Daten ließen sich nicht löschen; die App versucht es beim nächsten Start erneut.';
  }
  const session = storedSession();
  if (session !== null) {
    await claimLocalData(session.userId, { adapters: closedLocalData(), store: keyValueStore, rescue: rescueStore });
  }
  return { session, notice };
}

/** Meldet sich beim Test-Anmeldedienst an und legt das Konto an oder findet es (ADR 0017). */
export async function signInForTest(config: SyncConfig, name: string): Promise<Session> {
  if (config.testLoginUrl === null) {
    throw new Error('Kein Test-Anmeldedienst konfiguriert');
  }
  const accessToken = await testLogin(config.testLoginUrl, name);
  const api = new ApiClient({ baseUrl: config.apiUrl, accessToken: async () => accessToken });
  const account = await api.createAccount();
  await claimLocalData(account.userId, { adapters: closedLocalData(), store: keyValueStore, rescue: rescueStore });
  const session: Session = { name, accessToken, userId: account.userId };
  deviceStorage.set(STORAGE_KEYS.authSession, JSON.stringify(session));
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
  readonly #api: ApiClient;
  readonly #localData: LocalDataAdapters;
  #closed = false;

  /** Öffnet die lokale Datenbank des Kontos, auf iOS und Android mit ihrem Schlüssel (ADR 0012). */
  static async open(config: SyncConfig, session: Session, events: SyncEvents): Promise<SyncClient> {
    return new SyncClient(config, session, events, await openDatabase(session.userId));
  }

  private constructor(config: SyncConfig, session: Session, { onProblem, onRejected }: SyncEvents, database: CommonPowerSyncDatabase) {
    this.session = session;
    this.deviceId = deviceId();
    this.database = database;
    const clock = new DeviceClock(this.deviceId);
    const api = new ApiClient({ baseUrl: config.apiUrl, accessToken: async () => session.accessToken });
    this.#api = api;
    this.#localData = localDataAdapters(() => (this.#closed ? null : this.database));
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
    if (this.#closed) {
      return;
    }
    this.#closed = true;
    await this.database.disconnect();
    await this.database.close();
  }

  async pendingUploads(): Promise<number> {
    return (await this.database.getUploadQueueStats()).count;
  }

  /** Wartet, bis PowerSync alles hochgeladen hat; liefert, was danach noch wartet. */
  waitForUploads(timeoutMs = 20_000): Promise<number> {
    return waitForUploads(this.database, { timeoutMs });
  }

  /** Was noch nicht hochgeladen ist, als Datei zum Sichern vor dem Abmelden (ADR 0012, Punkt 4). */
  async unsentChanges(): Promise<ChangeSet> {
    const changes = await readUnsentChanges(this.database);
    return createChangeSet({ userId: this.session.userId, deviceId: this.deviceId, now: new Date() }, changes);
  }

  /**
   * Abmelden oder Konto wechseln (ADR 0012, Punkte 3 und 4): Gerät beim Server abmelden, dann
   * alle lokalen Daten löschen. Hochladen oder Sichern bietet die Ansicht vorher an.
   */
  async signOut(reason: 'sign-out' | 'account-switch' = 'sign-out'): Promise<SignOutReport> {
    const report = await signOutAndWipe({
      reason,
      api: this.#api,
      deviceId: this.deviceId,
      adapters: this.#localData,
      store: keyValueStore,
    });
    this.#closed = true;
    return report;
  }

  /** Der Server hat das Gerät abgemeldet (409): Ungesendetes retten, dann alles andere löschen. */
  async rescueAfterRevocation(): Promise<RevokedReport> {
    const report = await rescueAndWipe({
      database: this.database,
      userId: this.session.userId,
      deviceId: this.deviceId,
      rescue: rescueStore,
      adapters: this.#localData,
      store: keyValueStore,
    });
    this.#closed = true;
    return report;
  }

  /** Gerettete Änderungen dieses Kontos aus einer früheren Abmeldung durch den Server. */
  async rescuedChanges(): Promise<ChangeSet | null> {
    const set = await rescueStore.load();
    return set !== null && set.userId === this.session.userId ? set : null;
  }

  /** Übernimmt gerettete Änderungen als neue Änderungen; danach ist das Paket weg. */
  async applyRescued(set: ChangeSet): Promise<ApplyReport> {
    const report = await applyChangeSet(set, { writer: this.writer, database: this.database });
    await rescueStore.remove();
    return report;
  }

  discardRescued(): Promise<void> {
    return rescueStore.remove();
  }
}
