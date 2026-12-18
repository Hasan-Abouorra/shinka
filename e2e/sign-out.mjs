#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test zu Abmelden, Kontowechsel und Rettungspaket (ADR 0012, Roadmap-Schritt 3,
 * Teil 2). Zwei Browser-Kontexte sind zwei Geräte desselben Kontos. Geprüft wird über die echte
 * App, PowerSync und die API:
 * - Vor dem Abmelden bietet die App an, Ungesendetes hochzuladen oder als Datei zu sichern.
 * - Nach dem Abmelden liegt im Browser nichts mehr: keine Datenbank, kein Wert, kein Cache. Der
 *   Server kennt das Gerät als abgemeldet.
 * - Meldet A das Gerät B beim Server ab, sichert B seine ungesendete Änderung im Rettungspaket,
 *   löscht alles andere und bietet sie nach der nächsten Anmeldung zum Übernehmen an.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/abmelden.mp4.
 */
import { readFileSync } from 'node:fs';
import { api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-ab`;

function assertEqual(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: erwartet ${JSON.stringify(expected)}, gefunden ${JSON.stringify(actual)}`);
  }
}

const passed = await runScenario(
  {
    name: 'abmelden',
    title: 'Abmelden, Kontowechsel und Rettungspaket',
    intro: 'Zwei Browser sind zwei Geräte desselben Kontos, jedes mit eigener Datenbank und eigenem Netz',
    steps: 8,
  },
  async ({ a, b, step, setOnline }) => {
    let firstDevice = null;

    await step('Beide Geräte melden sich mit demselben Testkonto an', async () => {
      await Promise.all([a.signIn(ACCOUNT), b.signIn(ACCOUNT)]);
      firstDevice = (await b.session()).deviceId;
    });

    await step('B legt ohne Netz eine Quest an; beim Abmelden fragt die App, was damit geschehen soll', async () => {
      await setOnline(b, false);
      await eventually('B ist getrennt', async () => !(await b.connected()));
      await b.create('Notiz von B, ungesendet');
      await eventually('B wartet mit einer Änderung', async () => (await b.pending()) === 1);
      await b.page.getByTestId('sign-out').click();
      await eventually('B nennt die ungesendete Änderung', async () =>
        (await b.text('sign-out-pending')).startsWith('1 Änderung noch nicht hochgeladen'),
      );
      if (await b.page.getByTestId('sign-out-upload').isEnabled()) {
        throw new Error('Hochladen ist ohne Netz möglich');
      }
    });

    await step('B sichert die Änderung als Datei', async () => {
      const [download] = await Promise.all([
        b.page.waitForEvent('download'),
        b.page.getByTestId('sign-out-export').click(),
      ]);
      const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
      assertEqual(file.format, 'shinka-unsent-changes', 'Format der Datei');
      assertEqual(file.deviceId, firstDevice, 'Gerät in der Datei');
      assertEqual(file.changes.map((change) => [change.op, change.data?.title]), [['PUT', 'Notiz von B, ungesendet']], 'Änderungen in der Datei');
      await b.page.getByTestId('sign-out-exported').waitFor({ timeout: 5_000 });
    });

    await step('B ist wieder online, lädt vor dem Abmelden hoch, und danach liegt nichts mehr im Browser', async () => {
      await setOnline(b, true);
      await eventually('B kann hochladen', () => b.page.getByTestId('sign-out-upload').isEnabled());
      await b.page.getByTestId('sign-out-upload').click();
      await b.waitForSignIn();
      await eventually('A zeigt die Quest von B', async () => (await a.titles()).includes('Notiz von B, ungesendet'));
      assertEqual(await b.browserStorage(), { localStorage: [], indexedDB: [], caches: [] }, 'Browser von B nach dem Abmelden');
      const devices = await api(a, 'GET', '/v1/devices');
      const old = devices.find((device) => device.deviceId === firstDevice);
      assertEqual([old?.state, old?.revokeReason], ['REVOKED', 'SIGNED_OUT'], 'Altes Gerät B beim Server');
    });

    let secondDevice = null;
    await step('B meldet sich wieder an und bekommt eine neue Geräte-ID', async () => {
      await b.signIn(ACCOUNT);
      secondDevice = (await b.session()).deviceId;
      if (secondDevice === null || secondDevice === firstDevice) {
        throw new Error('B hat keine neue Geräte-ID');
      }
      await eventually('B zeigt die Quest wieder', async () => (await b.titles()).includes('Notiz von B, ungesendet'));
    });

    await step('B legt ohne Netz eine Quest an, und A entfernt Gerät B beim Server', async () => {
      await setOnline(b, false);
      await eventually('B ist getrennt', async () => !(await b.connected()));
      await b.create('Rettung von B');
      await api(a, 'DELETE', `/v1/devices/${secondDevice}`);
    });

    await step('B ist wieder online: Der Server lehnt ab, B rettet die Quest und löscht alles andere', async () => {
      await setOnline(b, true);
      await b.waitForSignIn();
      await eventually('B nennt die gerettete Änderung', async () =>
        (await b.text('sign-in-notice')).includes('1 Änderung vor dem Hochladen gesichert'),
      );
      assertEqual(
        await b.browserStorage(),
        { localStorage: ['shinka.rescue-bundle'], indexedDB: [], caches: [] },
        'Browser von B nach der Abmeldung durch den Server',
      );
      if ((await a.titles()).includes('Rettung von B')) {
        throw new Error('Die Quest ist trotz Ablehnung bei A angekommen');
      }
    });

    await step('B meldet sich mit demselben Konto an und übernimmt die Quest; A sieht sie', async () => {
      await b.signIn(ACCOUNT);
      await eventually('B bietet die gerettete Änderung an', async () => (await b.text('rescue-count')) === '1 Änderung gerettet');
      await b.page.getByTestId('rescue-apply').click();
      await eventually('B hat übernommen', async () => (await b.text('rescue-result')) === '1 Änderung übernommen.');
      await eventually('A zeigt die gerettete Quest', async () => (await a.titles()).includes('Rettung von B'));
      await pause(500);
      const { localStorage } = await b.browserStorage();
      if (localStorage.includes('shinka.rescue-bundle')) {
        throw new Error('Das Rettungspaket liegt nach dem Übernehmen noch im Browser');
      }
    });
  },
);
process.exit(passed ? 0 : 1);
