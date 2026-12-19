#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test der Anmeldung per E-Mail-Code (ADR 0019): Die App spricht über
 * `@supabase/auth-js` mit den Endpunkten von Supabase Auth, hier nachgebildet vom
 * Test-Anmeldedienst. Geprüft wird über die echte App, PowerSync und die API:
 * - Ein falscher Code wird abgelehnt, der richtige meldet an.
 * - Zwei Geräte mit derselben Adresse gleichen über dasselbe Konto ab.
 * - Beim Abmelden endet die Sitzung beim Anmeldedienst, und im Browser bleibt nichts zurück.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/e-mail-anmeldung.mp4.
 */
import { LOGIN_URL, eventually, runScenario } from './harness.mjs';

const EMAIL = `e2e-${Date.now().toString(36)}@example.org`;

function assertEqual(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: erwartet ${JSON.stringify(expected)}, gefunden ${JSON.stringify(actual)}`);
  }
}

const logouts = async () => (await (await fetch(`${LOGIN_URL}/test/logouts`)).json()).length;

const passed = await runScenario(
  {
    name: 'e-mail-anmeldung',
    title: 'Anmeldung per E-Mail-Code',
    intro: 'Zwei Browser melden sich ohne Passwort mit einem Code per E-Mail an',
    steps: 4,
  },
  async ({ a, b, step }) => {
    await step('A fordert einen Code an; ein falscher wird abgelehnt, der richtige meldet an', async () => {
      await a.signInWithEmail(EMAIL, { wrongCodeFirst: true });
    });

    await step('B meldet sich mit derselben Adresse an; beide gleichen über dasselbe Konto ab', async () => {
      await b.signInWithEmail(EMAIL);
      await a.create('Notiz nach der E-Mail-Anmeldung');
      await eventually('B zeigt die Quest von A', async () => (await b.titles()).includes('Notiz nach der E-Mail-Anmeldung'));
    });

    let before = 0;
    await step('A meldet sich ab: Die Sitzung beim Anmeldedienst endet, und im Browser bleibt nichts', async () => {
      before = await logouts();
      await a.signOut();
      await eventually('Der Anmeldedienst hat die Abmeldung erhalten', async () => (await logouts()) === before + 1);
      assertEqual(await a.browserStorage(), { localStorage: [], indexedDB: [], caches: [] }, 'Browser von A nach dem Abmelden');
    });

    await step('B bleibt angemeldet und lädt weiter hoch', async () => {
      await b.create('Notiz von B danach');
      await eventually('B hat hochgeladen', async () => (await b.connected()) && (await b.pending()) === 0);
    });
  },
);
process.exit(passed ? 0 : 1);
