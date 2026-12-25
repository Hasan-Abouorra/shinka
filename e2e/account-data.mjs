#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 3 (ADR 0031): Konto und Daten im Profil. Gerät A ist ein
 * Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Testkonto. Geprüft wird über die echte App,
 * PowerSync und die API:
 * - Das Profil zeigt den Stand des Abgleichs und wartende Änderungen; fehlen sie im Export, sagt es das.
 * - Beide Geräte stehen mit Plattform in der Liste, dieses zuerst; jedes legt dafür seine Zeile in `devices` an.
 * - Der Export als JSON enthält die Daten vom Server, die CSV-Datei beginnt mit der Byte-Reihenfolge-Marke.
 * - Ein entferntes Gerät löscht beim nächsten Start seine Daten; die Liste zeigt es nur noch als Zahl.
 * - Konto löschen: erst das Angebot zu sichern, dann die Bestätigung mit „löschen“; danach ist nichts mehr
 *   im Browser, die API kennt das Konto nicht mehr, und das andere Gerät meldet sich beim nächsten Start ab.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/account-data.mp4.
 */
import { readFileSync } from 'node:fs';
import { TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-account-data`;
const DESKTOP = { width: 1280, height: 800 };
const EMPTY = { localStorage: [], indexedDB: [], caches: [] };

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).textContent({ timeout: 2_000 }).catch(() => null);
}

/** Wartet, bis ein Text passt; die Screens zeichnen neu, sobald Abfrage oder API antworten. */
async function expectText(device, testId, pattern, what, timeout = 10_000) {
  let last = null;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    last = await text(device, testId);
    if (pattern.test(last ?? '')) {
      return;
    }
    await pause(100);
  }
  throw new Error(`${device.id}, ${what}: erwartet ${pattern}, gefunden ${JSON.stringify(last)}`);
}

function exact(value) {
  return new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

async function visible(device, testId) {
  return device.page.getByTestId(testId).first().isVisible().catch(() => false);
}

async function enabled(device, testId) {
  return device.page.getByTestId(testId).isEnabled({ timeout: 2_000 }).catch(() => false);
}

async function openTab(device, tab) {
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

/** Heutiger Tag im Browser des Geräts, wie die App ihn für die Dateinamen nimmt. */
function localDay(device) {
  return device.page.evaluate(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
}

/** Klickt und fängt den Download ab; liefert Namen und Inhalt als Bytes. */
async function download(device, testId) {
  const [file] = await Promise.all([device.page.waitForEvent('download', { timeout: TIMEOUT }), device.page.getByTestId(testId).click()]);
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

const passed = await runScenario(
  {
    name: 'account-data',
    title: 'Konto und Daten',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 7,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    let deviceA = null;
    let deviceB = null;

    await step('Beide melden sich an; das Profil zeigt den Stand des Abgleichs und beide Geräte als Browser, dieses zuerst', async () => {
      await signInApp(a);
      await signInApp(b);
      deviceA = (await a.session()).deviceId;
      deviceB = (await b.session()).deviceId;
      await openTab(a, 'profile');
      await expectText(a, 'profile-sync-status', /^Verbunden, zuletzt abgeglichen (gerade eben|vor .+)\.$/, 'Stand des Abgleichs');
      await expectText(a, 'profile-sync-pending', exact('Alle Änderungen sind beim Server.'), 'Nichts wartet');
      await expectText(a, `profile-device-name-${deviceA}`, exact('Browser · dieses Gerät'), 'A selbst', TIMEOUT);
      await expectText(a, `profile-device-name-${deviceB}`, exact('Browser'), 'B mit Plattform', TIMEOUT);
      await expectText(a, `profile-device-seen-${deviceB}`, exact('zuletzt heute'), 'Letzter Kontakt von B');
      const order = await a.page.locator('[data-testid^="profile-device-name-"]').evaluateAll((nodes) => nodes.map((node) => node.dataset.testid));
      if (order[0] !== `profile-device-name-${deviceA}`) {
        throw new Error(`A steht nicht zuerst: ${JSON.stringify(order)}`);
      }
      if (await visible(a, `profile-device-remove-${deviceA}`)) {
        throw new Error('A bietet an, sich selbst zu entfernen');
      }
      const { tables } = await api(a, 'GET', '/v1/account/export');
      const platforms = Object.fromEntries((tables.devices ?? []).map((row) => [row.id, row.platform]));
      if (platforms[deviceA] !== 'web' || platforms[deviceB] !== 'web') {
        throw new Error(`Zeilen in devices beim Server: ${JSON.stringify(platforms)}`);
      }
    });

    await step('B setzt ohne Netz das Wochenziel auf sechs Tage: Das Profil nennt die wartende Änderung, und dass sie im Export fehlt', async () => {
      await openTab(b, 'profile');
      await expectText(b, 'profile-target-value', exact('5 aktive Tage pro Woche'), 'Wochenziel vorher');
      await setOnline(b, false);
      await b.page.getByTestId('profile-target-plus').click();
      await expectText(b, 'profile-target-value', exact('6 aktive Tage pro Woche'), 'Wochenziel ohne Netz');
      await expectText(b, 'profile-sync-status', /^Ohne Verbindung, zuletzt abgeglichen .+\.$/, 'Ohne Verbindung', TIMEOUT);
      await expectText(b, 'profile-sync-pending', exact('1 Änderung wartet auf den Upload.'), 'Eine wartende Änderung', TIMEOUT);
      await expectText(b, 'profile-export-pending', exact('1 Änderung ist noch nicht beim Server und fehlt im Export.'), 'Hinweis vor dem Export');
      await expectText(b, 'profile-export-upload', exact('Hochladen geht nur mit Netz'), 'Hochladen ohne Netz');
      if (await enabled(b, 'profile-export-json')) {
        throw new Error('B: Der Export geht ohne Netz');
      }
      await setOnline(b, true);
      // PowerSync lädt nach dem Verbinden von selbst hoch; „Erst hochladen“ wartet nur darauf und kann vorher
      // schon verschwunden sein.
      await eventually('B lädt hoch oder kann erst hochladen', async () => (await enabled(b, 'profile-export-upload')) || !(await visible(b, 'profile-export-pending')), TIMEOUT);
      await b.page.getByTestId('profile-export-upload').click({ timeout: 2_000 }).catch(() => {});
      await expectText(b, 'profile-sync-pending', exact('Alle Änderungen sind beim Server.'), 'Hochgeladen', TIMEOUT);
      await eventually('B: Der Hinweis ist weg', async () => !(await visible(b, 'profile-export-pending')), TIMEOUT);
    });

    await step('A exportiert alle Daten als JSON und die Vokabeln als CSV, benannt nach dem heutigen Tag', async () => {
      const day = await localDay(a);
      const json = await download(a, 'profile-export-json');
      if (json.name !== `shinka-export-${day}.json`) {
        throw new Error(`Name der JSON-Datei: ${json.name}`);
      }
      const data = JSON.parse(json.bytes.toString('utf8'));
      if (data.format !== 'shinka-export' || data.tables.profiles?.[0]?.weekly_target !== 6) {
        throw new Error(`Export ohne das Wochenziel von B: ${JSON.stringify(data.tables?.profiles ?? null)}`);
      }
      if ((data.tables.devices ?? []).length !== 2) {
        throw new Error(`Export mit ${(data.tables.devices ?? []).length} Geräten statt 2`);
      }
      const csv = await download(a, 'profile-export-csv');
      if (csv.name !== `shinka-vokabeln-${day}.csv`) {
        throw new Error(`Name der CSV-Datei: ${csv.name}`);
      }
      if (csv.bytes.subarray(0, 3).toString('hex') !== 'efbbbf' || !csv.bytes.subarray(3).toString('utf8').startsWith('language,code')) {
        throw new Error(`CSV-Datei beginnt mit ${JSON.stringify(csv.bytes.subarray(0, 20).toString('utf8'))}`);
      }
      await expectText(a, 'profile-export-saved', exact(`Gesichert: shinka-export-${day}.json, shinka-vokabeln-${day}.csv`), 'Gesicherte Dateien');
    });

    await step('A entfernt Gerät B; B löscht beim nächsten Start seine Daten, und A zeigt B nur noch als Zahl', async () => {
      await a.page.getByTestId(`profile-device-remove-${deviceB}`).click();
      await a.page.getByTestId(`profile-device-confirm-${deviceB}`).click();
      await eventually('A zeigt B nicht mehr', async () => !(await visible(a, `profile-device-${deviceB}`)), TIMEOUT);
      await expectText(a, 'profile-devices-revoked', exact('1 abgemeldetes Gerät'), 'Abgemeldete Geräte');
      const devices = await api(a, 'GET', '/v1/devices');
      const removed = devices.find((device) => device.deviceId === deviceB);
      if (removed?.state !== 'REVOKED' || removed?.revokeReason !== 'REMOVED') {
        throw new Error(`B beim Server: ${JSON.stringify(removed)}`);
      }
      await b.page.reload();
      await b.waitForSignIn();
      await expectText(b, 'sign-in-notice', /beim Server abgemeldet/, 'Hinweis auf B', TIMEOUT);
      const storage = await b.browserStorage();
      if (storage.localStorage.length > 0 || storage.indexedDB.length > 0) {
        throw new Error(`B nach dem Entfernen: ${JSON.stringify(storage)}`);
      }
    });

    await step('B meldet sich wieder an; A sieht das neue Gerät, sobald das Profil wieder vorn ist', async () => {
      await signInApp(b);
      const next = (await b.session()).deviceId;
      if (next === null || next === deviceB) {
        throw new Error('B hat keine neue Geräte-ID');
      }
      deviceB = next;
      await openTab(a, 'home');
      await openTab(a, 'profile');
      await expectText(a, `profile-device-name-${deviceB}`, exact('Browser'), 'Neues Gerät B', TIMEOUT);
      await expectText(a, 'profile-devices-revoked', exact('1 abgemeldetes Gerät'), 'Das alte B bleibt eine Zahl');
    });

    await step('A löscht das Konto: erst das Angebot zu sichern, dann die Bestätigung mit „löschen“; danach ist nichts mehr im Browser', async () => {
      await a.page.getByTestId('profile-delete').click();
      await expectText(a, 'profile-delete-next', exact('Ohne Sicherung weiter'), 'Weiter ohne Sicherung');
      const day = await localDay(a);
      const json = await download(a, 'profile-delete-export-json');
      if (json.name !== `shinka-export-${day}.json` || JSON.parse(json.bytes.toString('utf8')).format !== 'shinka-export') {
        throw new Error(`Sicherung vor dem Löschen: ${json.name}`);
      }
      await expectText(a, 'profile-delete-next', exact('Weiter'), 'Weiter nach der Sicherung');
      await a.page.getByTestId('profile-delete-next').click();
      const input = a.page.getByTestId('profile-delete-input');
      await input.pressSequentially('lösch', { delay: 30 });
      if (await enabled(a, 'profile-delete-confirm')) {
        throw new Error('A: Löschen geht schon mit einem halben Wort');
      }
      await input.fill('');
      await input.pressSequentially('LÖSCHEN', { delay: 30 });
      await eventually('A kann löschen', () => enabled(a, 'profile-delete-confirm'), 5_000);
      await a.page.getByTestId('profile-delete-confirm').click();
      await a.waitForSignIn();
      await expectText(a, 'sign-in-notice', exact('Dein Konto und alle Daten sind gelöscht.'), 'Hinweis auf A', TIMEOUT);
      const storage = await a.browserStorage();
      if (JSON.stringify(storage) !== JSON.stringify(EMPTY)) {
        throw new Error(`A nach dem Löschen: ${JSON.stringify(storage)}`);
      }
      const refused = await api(b, 'GET', '/v1/account/export').then(
        () => null,
        (thrown) => thrown.message,
      );
      if (refused === null || !refused.endsWith(': 401')) {
        throw new Error(`Die API liefert nach dem Löschen noch Daten: ${refused}`);
      }
    });

    await step('B merkt es beim nächsten Start und löscht seine Daten', async () => {
      await b.page.reload();
      await b.waitForSignIn();
      await expectText(b, 'sign-in-notice', exact('Das Konto ist gesperrt oder gelöscht; die lokalen Daten sind entfernt.'), 'Hinweis auf B', TIMEOUT);
      const storage = await b.browserStorage();
      if (storage.localStorage.length > 0 || storage.indexedDB.length > 0) {
        throw new Error(`B nach der Löschung: ${JSON.stringify(storage)}`);
      }
    });
  },
);
process.exit(passed ? 0 : 1);
