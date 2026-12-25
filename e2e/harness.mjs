/**
 * Gemeinsamer Rahmen der Ende-zu-Ende-Tests (ADR 0018): zwei Browser-Kontexte als zwei Geräte,
 * jedes mit eigenem, abschaltbarem Netz, Schritte mit Prüfung, Bericht, Konsolenprotokoll und
 * auf Wunsch ein Video beider Geräte nebeneinander.
 *
 * Umgebung:
 * - E2E_APP_URL     Adresse der Prüfansicht, Standard http://localhost:8081/sync; localhost gilt als
 *                   sichere Herkunft, die PowerSync im Browser braucht
 * - E2E_API_URL     Adresse der API für Prüfungen am Server, Standard http://localhost:8080
 * - E2E_LOGIN_URL   Adresse des Test-Anmeldedienstes, Standard http://localhost:6061
 * - E2E_CHROME      Pfad zu Chrome oder Chromium; sonst das Chromium von Playwright
 * - E2E_VIDEO       Pfad des Videos; leer schaltet die Aufnahme ab
 * - E2E_TIMEOUT_MS  Wartezeit je Prüfung, Standard 20000
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { DeviceNetwork } from './device-network.mjs';
import { DEVICE_VIEWPORT, Recorder } from './recorder.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const OUT = join(here, 'out');
export const APP_URL = process.env.E2E_APP_URL ?? 'http://localhost:8081/sync';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8080';
export const LOGIN_URL = process.env.E2E_LOGIN_URL ?? 'http://localhost:6061';
export const TIMEOUT = Number(process.env.E2E_TIMEOUT_MS ?? 20_000);

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function eventually(description, check, timeout = TIMEOUT) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    try {
      if (await check()) {
        return;
      }
      last = null;
    } catch (error) {
      last = error;
    }
    await pause(200);
  }
  throw new Error(`Nicht erreicht: ${description}${last ? ` (${last.message})` : ''}`);
}

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class Device {
  /** @param {Set<string>} typed alles, was ein Test eintippt; darf in keinem Protokoll auftauchen */
  constructor(id, page, network, typed) {
    this.id = id;
    this.page = page;
    this.network = network;
    this.typed = typed;
  }

  text(testId) {
    return this.page.getByTestId(testId).textContent({ timeout: 2_000 });
  }

  async titles() {
    return this.page.locator('[data-testid^="quest-title-"]').allTextContents();
  }

  async questId(title) {
    const element = this.page.locator('[data-testid^="quest-title-"]', { hasText: new RegExp(`^${escapeRegex(title)}$`) }).first();
    const testId = await element.getAttribute('data-testid', { timeout: 2_000 });
    return testId.replace('quest-title-', '');
  }

  async statusOf(title) {
    return this.text(`quest-status-${await this.questId(title)}`);
  }

  async pending() {
    return Number(/(\d+)/.exec(await this.text('sync-pending'))?.[1] ?? Number.NaN);
  }

  async connected() {
    return (await this.text('sync-connection')) === 'Verbunden';
  }

  async signIn(name) {
    await this.page.getByTestId('login-name').pressSequentially(name, { delay: 25 });
    await this.page.getByTestId('login-submit').click();
    await eventually(`${this.id} ist verbunden`, () => this.connected());
    // Nach der Anmeldung legt das Gerät seine Zeile in `devices` an (ADR 0031); erst wenn sie hochgeladen
    // ist, zählen die Tests nur ihre eigenen Änderungen.
    await eventually(`${this.id} hat alles hochgeladen`, async () => (await this.pending()) === 0);
  }

  /**
   * Anmeldung per E-Mail-Code (ADR 0019). Den Code liefert der Test-Anmeldedienst statt einer E-Mail.
   * Mit `wrongCodeFirst` tippt das Gerät erst einen falschen Code und erwartet die Fehlermeldung.
   */
  async signInWithEmail(email, { wrongCodeFirst = false } = {}) {
    this.typed.add(email);
    await this.page.getByTestId('email-input').pressSequentially(email, { delay: 20 });
    await this.page.getByTestId('email-send').click();
    await this.page.getByTestId('email-sent').waitFor({ timeout: TIMEOUT });
    const response = await fetch(`${LOGIN_URL}/test/codes/${encodeURIComponent(email)}`);
    const { code } = await response.json();
    const input = this.page.getByTestId('code-input');
    if (wrongCodeFirst) {
      await input.pressSequentially(code === '000000' ? '111111' : '000000', { delay: 20 });
      await this.page.getByTestId('code-submit').click();
      await eventually(`${this.id} lehnt den falschen Code ab`, async () =>
        (await this.text('email-error')).includes('abgelaufen oder stimmt nicht'),
      );
      await input.fill('');
    }
    await input.pressSequentially(code, { delay: 20 });
    await this.page.getByTestId('code-submit').click();
    await eventually(`${this.id} ist verbunden`, () => this.connected());
  }

  async create(title) {
    this.typed.add(title);
    await this.page.getByTestId('new-quest-title').pressSequentially(title, { delay: 35 });
    await this.page.getByTestId('new-quest-submit').click();
    await eventually(`${this.id} zeigt „${title}“`, async () => (await this.titles()).includes(title), 5_000);
  }

  async rename(title, newTitle) {
    this.typed.add(newTitle);
    const id = await this.questId(title);
    await this.page.getByTestId(`quest-edit-${id}`).click();
    const input = this.page.getByTestId(`quest-title-input-${id}`);
    await input.fill('');
    await input.pressSequentially(newTitle, { delay: 35 });
    await this.page.getByTestId(`quest-save-${id}`).click();
    await eventually(`${this.id} zeigt „${newTitle}“`, async () => (await this.titles()).includes(newTitle), 5_000);
  }

  async toggle(title) {
    const id = await this.questId(title);
    const before = await this.text(`quest-status-${id}`);
    await this.page.getByTestId(`quest-status-${id}`).click();
    await eventually(`${this.id} hat den Status von „${title}“ geändert`, async () => (await this.text(`quest-status-${id}`)) !== before, 5_000);
  }

  /** Abmelden ohne Ungesendetes: Die App fragt nicht nach und zeigt danach die Anmeldung. */
  async signOut() {
    await this.page.getByTestId('sign-out').click();
    await this.waitForSignIn();
  }

  waitForSignIn() {
    return this.page.getByTestId('login-name').waitFor({ timeout: TIMEOUT });
  }

  /** Was die App im Browser abgelegt hat: Werte im localStorage und Datenbanken im IndexedDB. */
  browserStorage() {
    return this.page.evaluate(async () => ({
      localStorage: Object.keys(globalThis.localStorage).sort(),
      indexedDB: (await globalThis.indexedDB.databases()).map((entry) => entry.name).sort(),
      caches: await globalThis.caches.keys(),
    }));
  }

  /** Sitzung und Geräte-ID, wie die App sie gerade hält. */
  session() {
    return this.page.evaluate(() => ({
      session: JSON.parse(localStorage.getItem('shinka.auth-session') ?? 'null'),
      deviceId: localStorage.getItem('shinka.device-id'),
    }));
  }
}

/**
 * Schaltet im Profil „XP in Meldungen“ ein (ADR 0036) und kehrt zu den Quests zurück. Bei „Dezent“, dem Standard,
 * nennen Meldungen nach dem Abhaken sonst keine XP; Tests, die „+20 XP Development“ und Ähnliches prüfen, rufen
 * das nach der Anmeldung auf.
 *
 * Der Schalter gilt für das Konto. Hat ihn schon ein anderes Gerät eingeschaltet, wartet `{ click: false }` nur, bis
 * das per Sync ankommt; ein Klick genau dann, wenn der Wert eintrifft, schaltete ihn sonst wieder aus. Nach einem
 * Klick zeigt der Schalter kurz den alten Wert, bis das Schreiben fertig ist; deshalb prüft die Schleife erst nach
 * einer Pause und klickt erneut, falls er dann aus ist.
 */
export async function showXpInMessages(device, { click = true } = {}) {
  await device.page.getByTestId('tab-profile').click({ timeout: TIMEOUT });
  const toggle = device.page.getByTestId('profile-xp-toasts');
  await toggle.waitFor({ timeout: TIMEOUT });
  const on = () => toggle.locator('input').isChecked({ timeout: 2_000 }).catch(() => false);
  await eventually(`${device.id}: XP in Meldungen ist an`, async () => {
    if (click && !(await on())) {
      await toggle.click();
    }
    await pause(800);
    return on();
  });
  await device.page.getByTestId('tab-quests').click({ timeout: TIMEOUT });
}

/** Ruft die API mit dem Zugangstoken eines Geräts auf, etwa um Geräte zu prüfen oder zu entfernen. */
export async function api(device, method, path) {
  const { session } = await device.session();
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${session.accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`${method} ${path}: ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

/**
 * Führt ein Szenario mit zwei Geräten aus. Am Ende prüft ein eigener Schritt, dass kein Text, den
 * der Test eingetippt hat, in den Konsolen der Browser auftaucht (ADR 0012, Punkt 6).
 *
 * @param {{ name: string, title: string, intro: string, steps: number, video: string, path?: string,
 *   viewports?: { a?: { width: number, height: number }, b?: { width: number, height: number } } }} options
 *   `path` öffnet statt der Sync-Testansicht eine andere Seite der App, etwa `/` für die Screens aus Schritt 4.
 *   `viewports` gibt einem Gerät eine andere Fenstergröße, etwa einen Desktop; sonst ein Smartphone.
 * @param {(context: { a: Device, b: Device, devices: Device[], step: Function, setOnline: Function }) => Promise<void>} scenario
 */
export async function runScenario(options, scenario) {
  const totalSteps = options.steps + 1;
  const video = process.env.E2E_VIDEO ?? join(OUT, `${options.name}.mp4`);
  const report = { scenario: options.name, started: new Date().toISOString(), steps: [], passed: false };
  const browser = await chromium.launch({
    executablePath: process.env.E2E_CHROME || undefined,
    args: ['--disable-component-update', '--disable-background-networking', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])],
  });
  const viewports = { a: options.viewports?.a ?? DEVICE_VIEWPORT, b: options.viewports?.b ?? DEVICE_VIEWPORT };
  const recorder = video === '' ? null : await Recorder.start(browser, viewports);
  const devices = [];
  const typed = new Set();
  const consoleLog = [];
  let stepNumber = 0;

  const step = async (text, action) => {
    stepNumber += 1;
    const kicker = `Schritt ${stepNumber} von ${totalSteps}`;
    console.log(`${kicker}: ${text}`);
    await recorder?.caption(kicker, text);
    const started = Date.now();
    await action();
    report.steps.push({ step: stepNumber, text, ms: Date.now() - started });
    await pause(1_800);
  };

  const setOnline = async (device, online) => {
    device.network.setOnline(online);
    await recorder?.network(device.id, online);
  };

  try {
    for (const id of ['a', 'b']) {
      const network = new DeviceNetwork(`Gerät ${id.toUpperCase()}`);
      const context = await browser.newContext({ viewport: viewports[id], proxy: { server: await network.start() }, acceptDownloads: true });
      const page = await context.newPage();
      const record = (source) => (message) => consoleLog.push(`${new Date().toISOString()} [${id}${source}] ${message.type()} ${message.text()}`);
      page.on('pageerror', (error) => console.error(`[${id}] ${error.message}`));
      page.on('console', record(''));
      page.on('worker', (worker) => worker.on?.('console', record(' worker')));
      await page.goto(options.path === undefined ? APP_URL : new URL(options.path, APP_URL).href);
      await recorder?.attach(id, page);
      devices.push(new Device(id, page, network, typed));
    }
    const [a, b] = devices;
    await recorder?.caption(options.title, options.intro);
    await pause(2_000);

    await scenario({ a, b, devices, step, setOnline });

    await step('Die Konsolen beider Browser enthalten keinen der eingetippten Texte', async () => {
      const leaked = [...typed].filter((text) => consoleLog.some((line) => line.includes(text)));
      if (leaked.length > 0) {
        throw new Error(`In der Konsole stehen eingetippte Texte: ${leaked.join(', ')}`);
      }
    });
    report.passed = true;
    await recorder?.caption('Alle Schritte bestanden', `${totalSteps} von ${totalSteps} Prüfungen erfüllt`);
    await pause(2_500);
  } catch (error) {
    report.error = error.message;
    console.error(`FEHLER: ${error.message}`);
    await recorder?.caption('Nicht bestanden', error.message).catch(() => {});
    await pause(2_000);
  } finally {
    report.finished = new Date().toISOString();
    if (recorder !== null) {
      report.video = await recorder.finish(video).catch((error) => `nicht geschrieben: ${error.message}`);
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${options.name}-bericht.json`), `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(join(OUT, `${options.name}-konsole.log`), `${consoleLog.join('\n')}\n`);
    for (const device of devices) {
      await device.network.stop().catch(() => {});
    }
    await browser.close();
  }
  console.log(report.passed ? `Bestanden: ${report.steps.length} Schritte` : 'Nicht bestanden');
  if (process.env.GITHUB_ACTIONS === 'true') {
    // Ergebnis als Hinweis am Lauf: auf der Seite des Pull Requests und über die API lesbar.
    const lines = [
      report.passed ? `Bestanden: ${report.steps.length} von ${totalSteps} Schritten` : `Nicht bestanden: ${report.error}`,
      ...report.steps.map((entry) => `${entry.step}. ${entry.text} (${entry.ms} ms)`),
      `Video: ${report.video ?? 'keins'}`,
    ];
    const text = lines.join('\n').replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    const title = options.title.replaceAll('%', '%25').replaceAll(':', '%3A').replaceAll(',', '%2C');
    console.log(`::${report.passed ? 'notice' : 'error'} title=${title}::${text}`);
  }
  return report.passed;
}
