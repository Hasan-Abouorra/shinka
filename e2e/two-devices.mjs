#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test der Synchronisierung mit zwei Geräten (Roadmap-Schritt 3, ADR 0018).
 *
 * Zwei Browser-Kontexte sind zwei Geräte desselben Kontos, jedes mit eigener lokaler Datenbank und
 * eigenem Netz, das sich abschalten lässt. Der Test prüft über die echte App, PowerSync und die API:
 * Abgleich im Netz, Arbeit ohne Netz, Zusammenführen nach Feldern, Konflikt im selben Feld und dass
 * ein anderes Konto nichts davon sieht. Jeder Schritt wird geprüft; schlägt einer fehl, endet der
 * Test mit Code 1. Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt
 * standardmäßig unter e2e/out/zwei-geraete.mp4.
 */
import { eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}`;
const OTHER_ACCOUNT = `${ACCOUNT}-zwei`;

const passed = await runScenario(
  {
    name: 'zwei-geraete',
    title: 'Synchronisierung mit zwei Geräten',
    intro: 'Zwei Browser sind zwei Geräte, jedes mit eigener Datenbank und eigenem Netz',
    steps: 8,
  },
  async ({ a, b, devices, step, setOnline }) => {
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
  },
);
process.exit(passed ? 0 : 1);
