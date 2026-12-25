#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 7 (ADR 0035): Benachrichtigungen im Browser. Benachrichtigungen gibt es
 * nur in der App für iOS und Android; das Profil sagt das im Browser und zeigt keine Schalter. Die Schalter, die
 * geplante Erinnerung und das Löschen beim Abmelden prüft der Ablauf im Android-Emulator.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs.
 */
import { TIMEOUT, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-notify`;
const DESKTOP = { width: 1280, height: 800 };

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

const passed = await runScenario(
  {
    name: 'notifications',
    title: 'Benachrichtigungen im Browser',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 1,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step('Das Profil sagt im Browser, dass es Benachrichtigungen nur in der App gibt, und zeigt keine Schalter', async () => {
      for (const device of [a, b]) {
        await signInApp(device);
        await device.page.getByTestId('tab-profile').click({ timeout: TIMEOUT });
        const hint = device.page.getByTestId('profile-notify-web');
        await hint.waitFor({ timeout: TIMEOUT });
        const text = await hint.textContent();
        if (text !== 'Benachrichtigungen gibt es in der App für iOS und Android. Im Browser schickt SHINKA keine.') {
          throw new Error(`${device.id}: Hinweis ${JSON.stringify(text)}`);
        }
        await pause(500);
        if ((await device.page.getByTestId('profile-notify-reminders').count()) !== 0) {
          throw new Error(`${device.id}: Schalter für Erinnerungen im Browser`);
        }
      }
    });
  },
);

process.exit(passed ? 0 : 1);
