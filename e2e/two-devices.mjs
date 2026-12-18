#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test der Synchronisierung mit zwei Geräten (Roadmap-Schritt 3, ADR 0018).
 *
 * Zwei Browser-Kontexte sind zwei Geräte desselben Kontos, jedes mit eigener lokaler Datenbank und
 * eigenem Netz, das sich abschalten lässt. Der Test prüft über die echte App, PowerSync und die API:
 * Abgleich im Netz, Arbeit ohne Netz, Zusammenführen nach Feldern, Konflikt im selben Feld und dass
 * ein anderes Konto nichts davon sieht. Jeder Schritt wird geprüft; schlägt einer fehl, endet der
 * Test mit Code 1. Auf Wunsch entsteht dabei ein Video beider Geräte nebeneinander.
 *
 * Umgebung:
 * - E2E_APP_URL     Adresse der Prüfansicht, Standard http://localhost:8081/sync; localhost gilt als
 *                   sichere Herkunft, die PowerSync im Browser braucht
 * - E2E_CHROME      Pfad zu Chrome oder Chromium; sonst das Chromium von Playwright
 * - E2E_VIDEO       Pfad des Videos, Standard e2e/out/zwei-geraete.mp4; leer schaltet die Aufnahme ab
 * - E2E_TIMEOUT_MS  Wartezeit je Prüfung, Standard 20000
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { DeviceNetwork } from './device-network.mjs';
import { DEVICE_VIEWPORT, Recorder } from './recorder.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const APP_URL = process.env.E2E_APP_URL ?? 'http://localhost:8081/sync';
const VIDEO = process.env.E2E_VIDEO ?? join(here, 'out', 'zwei-geraete.mp4');
const TIMEOUT = Number(process.env.E2E_TIMEOUT_MS ?? 20_000);
const ACCOUNT = `e2e-${Date.now().toString(36)}`;
const OTHER_ACCOUNT = `${ACCOUNT}-zwei`;
const TOTAL_STEPS = 8;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { account: ACCOUNT, started: new Date().toISOString(), steps: [], passed: false };

async function eventually(description, check, timeout = TIMEOUT) {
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

class Device {
  constructor(id, page, network) {
    this.id = id;
    this.page = page;
    this.network = network;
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
  }

  async create(title) {
    await this.page.getByTestId('new-quest-title').pressSequentially(title, { delay: 35 });
    await this.page.getByTestId('new-quest-submit').click();
    await eventually(`${this.id} zeigt „${title}“`, async () => (await this.titles()).includes(title), 5_000);
  }

  async rename(title, newTitle) {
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

  async signOut() {
    await this.page.getByTestId('sign-out').click();
    await this.page.getByTestId('login-name').waitFor({ timeout: TIMEOUT });
  }
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.E2E_CHROME || undefined,
    args: ['--disable-component-update', '--disable-background-networking', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])],
  });
  const recorder = VIDEO === '' ? null : await Recorder.start(browser);
  const devices = [];
  const consoleLog = [];
  let stepNumber = 0;

  const step = async (text, action) => {
    stepNumber += 1;
    const kicker = `Schritt ${stepNumber} von ${TOTAL_STEPS}`;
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
      const context = await browser.newContext({ viewport: DEVICE_VIEWPORT, proxy: { server: await network.start() } });
      const page = await context.newPage();
      page.on('pageerror', (error) => console.error(`[${id}] ${error.message}`));
      page.on('console', (message) => consoleLog.push(`${new Date().toISOString()} [${id}] ${message.type()} ${message.text()}`));
      await page.goto(APP_URL);
      await recorder?.attach(id, page);
      devices.push(new Device(id, page, network));
    }
    const [a, b] = devices;
    await recorder?.caption('Synchronisierung mit zwei Geräten', 'Zwei Browser sind zwei Geräte, jedes mit eigener Datenbank und eigenem Netz');
    await pause(2_000);

    await step('Beide Geräte melden sich mit demselben Testkonto an', async () => {
      await Promise.all([a.signIn(ACCOUNT), b.signIn(ACCOUNT)]);
    });

    await step('Gerät A legt eine Quest an, und sie erscheint auf Gerät B', async () => {
      await a.create('Laufen gehen');
      await eventually('B zeigt „Laufen gehen“', async () => (await b.titles()).includes('Laufen gehen'));
    });

    await step('Gerät A verliert das Netz', async () => {
      await setOnline(a, false);
      await eventually('A ist getrennt', async () => !(await a.connected()));
    });

    await step('Ohne Netz legt A eine Quest an und ändert einen Titel; B hakt dieselbe Quest ab', async () => {
      await a.create('Offline angelegt');
      await a.rename('Laufen gehen', 'Laufen gehen, 5 km');
      await b.toggle('Laufen gehen');
      await eventually('A wartet mit zwei Änderungen auf den Upload', async () => (await a.pending()) === 2);
      await eventually('B hat seine Änderung hochgeladen', async () => (await b.pending()) === 0);
      await pause(1_500);
      if ((await b.titles()).includes('Offline angelegt')) {
        throw new Error('B sieht die Quest, die A ohne Netz angelegt hat');
      }
      if ((await a.statusOf('Laufen gehen, 5 km')) !== 'Offen') {
        throw new Error('A sieht schon den Status von B, obwohl A offline ist');
      }
    });

    await step('A ist wieder online; beide Änderungen an „Laufen gehen“ bleiben erhalten', async () => {
      await setOnline(a, true);
      await eventually('A ist verbunden und hat alles hochgeladen', async () => (await a.connected()) && (await a.pending()) === 0);
      for (const device of devices) {
        await eventually(`${device.id} zeigt beide Quests mit dem neuen Titel`, async () => {
          const titles = await device.titles();
          return titles.includes('Offline angelegt') && titles.includes('Laufen gehen, 5 km') && !titles.includes('Laufen gehen');
        });
        await eventually(`${device.id} zeigt „Laufen gehen, 5 km“ als erledigt`, async () => (await device.statusOf('Laufen gehen, 5 km')) === 'Erledigt');
      }
    });

    // Entscheidend ist der Feldstempel, nicht die Reihenfolge der Uploads (ADR 0011): Die ältere
    // Änderung kommt hier zuletzt an und darf trotzdem nicht gewinnen.
    await step('Gleicher Titel, zuerst B ohne Netz, dann A: A gewinnt, obwohl B zuletzt hochlädt', async () => {
      await setOnline(b, false);
      await eventually('B ist getrennt', async () => !(await b.connected()));
      await b.rename('Offline angelegt', 'Titel von B, früher');
      await pause(1_000);
      await a.rename('Offline angelegt', 'Titel von A, später');
      await eventually('A hat hochgeladen', async () => (await a.pending()) === 0);
      await setOnline(b, true);
      await eventually('B hat hochgeladen', async () => (await b.pending()) === 0);
      for (const device of devices) {
        await eventually(`${device.id} zeigt „Titel von A, später“`, async () => {
          const titles = await device.titles();
          return titles.includes('Titel von A, später') && !titles.includes('Titel von B, früher');
        });
      }
    });

    await step('Gleicher Titel, zuerst A, dann B ohne Netz: B gewinnt, weil seine Änderung die spätere ist', async () => {
      await setOnline(b, false);
      await eventually('B ist getrennt', async () => !(await b.connected()));
      await a.rename('Titel von A, später', 'Titel von A');
      await eventually('A hat hochgeladen', async () => (await a.pending()) === 0);
      await pause(1_000);
      await b.rename('Titel von A, später', 'Titel von B');
      await setOnline(b, true);
      for (const device of devices) {
        await eventually(`${device.id} zeigt „Titel von B“`, async () => {
          const titles = await device.titles();
          return titles.includes('Titel von B') && !titles.includes('Titel von A');
        });
      }
    });

    await step('B meldet sich ab und mit einem anderen Konto an: dort ist nichts davon zu sehen', async () => {
      await b.signOut();
      await b.signIn(OTHER_ACCOUNT);
      await pause(2_000);
      await eventually('B zeigt keine Quests', async () => (await b.text('quest-count')) === 'Quests (0)');
      if ((await a.titles()).length !== 2) {
        throw new Error('A hat seine Quests verloren');
      }
    });

    report.passed = true;
    await recorder?.caption('Alle Schritte bestanden', `${TOTAL_STEPS} von ${TOTAL_STEPS} Prüfungen erfüllt`);
    await pause(2_500);
  } catch (error) {
    report.error = error.message;
    console.error(`FEHLER: ${error.message}`);
    await recorder?.caption('Test fehlgeschlagen', error.message).catch(() => {});
    await pause(2_000);
  } finally {
    report.finished = new Date().toISOString();
    if (recorder !== null) {
      mkdirSync(dirname(VIDEO), { recursive: true });
      report.video = await recorder.finish(VIDEO).catch((error) => `nicht geschrieben: ${error.message}`);
    }
    mkdirSync(join(here, 'out'), { recursive: true });
    writeFileSync(join(here, 'out', 'bericht.json'), `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(join(here, 'out', 'konsole.log'), `${consoleLog.join('\n')}\n`);
    for (const device of devices) {
      await device.network.stop().catch(() => {});
    }
    await browser.close();
  }
  console.log(report.passed ? `Bestanden: ${report.steps.length} Schritte` : 'Nicht bestanden');
  if (process.env.GITHUB_ACTIONS === 'true') {
    // Ergebnis als Hinweis am Lauf: auf der Seite des Pull Requests und über die API lesbar.
    const lines = [
      report.passed ? `Bestanden: ${report.steps.length} von ${TOTAL_STEPS} Schritten` : `Nicht bestanden: ${report.error}`,
      ...report.steps.map((step) => `${step.step}. ${step.text} (${step.ms} ms)`),
      `Video: ${report.video ?? 'keins'}`,
    ];
    const text = lines.join('\n').replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    console.log(`::${report.passed ? 'notice' : 'error'} title=Zwei Geräte offline::${text}`);
  }
  process.exit(report.passed ? 0 : 1);
}

await main();
