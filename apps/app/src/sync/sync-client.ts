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
  type AccountDeletion,
  type ApiProblem,
  type ApplyReport,
  type ChangeSet,
  type DeviceStatus,
  type LocalDataAdapters,
  type LocalWriter,
  type RevokedReport,
  type SignOutReport,
  type UploadResult,
} from '@shinka/sync';
import { emailCodeAuth } from '../auth/email-code';
import { supabaseAccessToken, supabaseAuth } from '../auth/supabase';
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

/** Neue UUIDv7 für eine Zeile, deren ID vor dem Schreiben feststehen muss, etwa eine Sprache und ihre Quest. */
export function newRowId(): string {
  return createUuidV7(uuidSource);
}

export interface Session {
  /** Supabase im Betrieb (E2); der Test-Anmeldedienst nur in Entwicklung und CI (ADR 0018). */
  readonly provider: 'supabase' | 'test';
  /** E-Mail-Adresse bei Supabase, Name des Testkontos beim Test-Anmeldedienst. */
  readonly name: string;
  /** Nur beim Test-Anmeldedienst; Supabase speichert und erneuert sein Token selbst. */
  readonly accessToken?: string;
  /** Eigene Nutzer-ID aus `POST /v1/account`, nie die Kennung des Anmeldedienstes. */
  readonly userId: string;
}

/** Zugangstoken für die eigene API, beim Test-Anmeldedienst fest, bei Supabase stets aktuell. */
function accessTokenFor(config: SyncConfig, session: Session): Promise<string> {
  if (session.provider === 'supabase') {
    if (config.supabase === null) {
      return Promise.reject(new Error('Supabase ist nicht eingerichtet'));
    }
    return supabaseAccessToken(config.supabase);
  }
  return Promise.resolve(session.accessToken ?? '');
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
    const session = JSON.parse(text) as Session & { provider?: Session['provider'] };
    // Sitzungen aus Teil 1 kannten nur den Test-Anmeldedienst.
    return { ...session, provider: session.provider ?? 'test' };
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

/**
 * Nach der Anmeldung beim Anmeldedienst: Konto bei der eigenen API holen oder anlegen (ADR 0017),
 * Daten eines anderen Kontos auf dem Gerät entfernen (ADR 0012) und die Sitzung merken.
 */
async function completeSignIn(config: SyncConfig, draft: Omit<Session, 'userId'>, accessToken: string): Promise<Session> {
  const api = new ApiClient({ baseUrl: config.apiUrl, accessToken: async () => accessToken });
  const account = await api.createAccount();
  await claimLocalData(account.userId, { adapters: closedLocalData(), store: keyValueStore, rescue: rescueStore });
  const session: Session = { ...draft, userId: account.userId };
  deviceStorage.set(STORAGE_KEYS.authSession, JSON.stringify(session));
  return session;
}

/** Meldet sich beim Test-Anmeldedienst an, nur in Entwicklung und CI (ADR 0018). */
export async function signInForTest(config: SyncConfig, name: string): Promise<Session> {
  if (config.testLoginUrl === null) {
    throw new Error('Kein Test-Anmeldedienst konfiguriert');
  }
  const accessToken = await testLogin(config.testLoginUrl, name);
  return completeSignIn(config, { provider: 'test', name, accessToken }, accessToken);
}

/** Schickt einen Code an die E-Mail-Adresse (Supabase, E2 und E7). */
export async function requestEmailCode(config: SyncConfig, email: string): Promise<void> {
  if (config.supabase === null) {
    throw new Error('Supabase ist nicht eingerichtet');
  }
  await emailCodeAuth(supabaseAuth(config.supabase)).requestCode(email);
}

/** Meldet sich mit dem Code aus der E-Mail an; Supabase speichert seine Sitzung selbst. */
export async function signInWithEmailCode(config: SyncConfig, email: string, code: string): Promise<Session> {
  if (config.supabase === null) {
    throw new Error('Supabase ist nicht eingerichtet');
  }
  const accessToken = await emailCodeAuth(supabaseAuth(config.supabase)).verifyCode(email, code);
  return completeSignIn(config, { provider: 'supabase', name: email.trim().toLowerCase() }, accessToken);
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
  readonly #config: SyncConfig;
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
    const api = new ApiClient({ baseUrl: config.apiUrl, accessToken: () => accessTokenFor(config, session) });
    this.#api = api;
    this.#config = config;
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
    const supabase = this.session.provider === 'supabase' ? this.#config.supabase : null;
    const report = await signOutAndWipe({
      reason,
      api: this.#api,
      deviceId: this.deviceId,
      endProviderSession:
        supabase === null
          ? undefined
          : async () => {
              await supabaseAuth(supabase).signOut({ scope: 'local' });
            },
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

  /**
   * Legt die Zeile dieses Geräts in `devices` an, falls sie fehlt (ADR 0031, Punkt 3): ID ist die
   * Geräte-ID, dazu die Plattform. So zeigen alle Geräte des Kontos, was für ein Gerät es ist.
   */
  async registerDevice(platform: 'ios' | 'android' | 'web'): Promise<boolean> {
    const known = await this.database.getAll('SELECT id FROM devices WHERE id = ?', [this.deviceId]);
    if (known.length > 0) {
      return false;
    }
    await this.writer.insert('devices', { platform }, { id: this.deviceId });
    return true;
  }

  /** Eigene Geräte vom Server, auch abgemeldete (ADR 0017, Punkt 5). */
  devices(): Promise<readonly DeviceStatus[]> {
    return this.#api.listDevices();
  }

  /** Ein anderes eigenes Gerät entfernen; es löscht beim nächsten Kontakt seine Daten (ADR 0012). */
  removeDevice(deviceId: string): Promise<void> {
    return this.#api.removeDevice(deviceId);
  }

  /** Alle Daten des Kontos beim Server als Text einer JSON-Datei (ADR 0017, Punkt 8). */
  exportAll(): Promise<string> {
    return this.#api.exportAccount();
  }

  /** Vokabeln beim Server als Text einer CSV-Datei (ADR 0017, Punkt 9). */
  exportVocabulary(): Promise<string> {
    return this.#api.exportVocabulary();
  }

  /** Konto mit allen Daten löschen, ohne Frist und ohne Widerruf (ADR 0017, Punkt 11). */
  deleteAccount(): Promise<AccountDeletion> {
    return this.#api.deleteAccount();
  }

  /**
   * Nach der Kontolöschung (ADR 0031, Punkt 9): alle lokalen Daten löschen wie beim Abmelden, aber ohne
   * Abmeldung beim Server, denn die Löschung hat dort schon alle Geräte abgemeldet.
   */
  async wipeAfterDeletion(): Promise<SignOutReport> {
    const supabase = this.session.provider === 'supabase' ? this.#config.supabase : null;
    const report = await signOutAndWipe({
      reason: 'sign-out',
      api: null,
      deviceId: null,
      endProviderSession:
        supabase === null
          ? undefined
          : async () => {
              await supabaseAuth(supabase).signOut({ scope: 'local' });
            },
      adapters: this.#localData,
      store: keyValueStore,
    });
    this.#closed = true;
    return report;
  }
}
