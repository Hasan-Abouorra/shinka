#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 2 (ADR 0030): das Profil. Gerät A ist ein Desktop-Browser,
 * Gerät B ein Smartphone, beide mit demselben Testkonto. Geprüft wird über die echte App, PowerSync und die
 * API:
 * - Das Profil ist ein eigener Tab mit Name, Welt, Intensität, Wochenziel und Konto; Abmelden steht dort
 *   statt auf Home.
 * - Name und Wochenziel gelten nach dem Abgleich auf dem anderen Gerät und beim Server.
 * - „Aus“ blendet XP und Stufen auf Home und in Progress aus und zeigt aktive Tage; „Dezent“ holt sie zurück.
 * - „XP in Meldungen“ steht nur bei „Dezent“ und ist zuerst aus (ADR 0036); eingeschaltet gilt es auf dem anderen
 *   Gerät und beim Server.
 * - Eine Welt gilt auf dem wählenden Gerät sofort, auf dem anderen nach „Jetzt wechseln“.
 * - Nach dem Abmelden bleibt keine Welt im Browser, und die Anmeldung erscheint in Yoru.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/profile.mp4.
 */
import { TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-profile`;
const DESKTOP = { width: 1280, height: 800 };
const NAME = 'Hana Tanaka';
const QUEST = 'Kniebeugen 3x10 heute';
const YORU = 'rgb(12, 20, 48)';
const ASA = 'rgb(243, 245, 250)';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).textContent({ timeout: 2_000 }).catch(() => null);
}

/** Wartet, bis ein Text passt; die Screens zeichnen neu, sobald die Abfrage antwortet. */
async function expectText(device, testId, pattern, what, timeout = 5_000) {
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

async function expectGone(device, testId, what, timeout = 5_000) {
  await eventually(`${device.id}: ${what}`, async () => !(await visible(device, testId)), timeout);
}

async function attribute(device, testId, name) {
  return device.page.getByTestId(testId).getAttribute(name, { timeout: 2_000 }).catch(() => null);
}

/** Hintergrund eines Screens, wie der Browser ihn zeichnet. */
function background(device, testId) {
  return device.page.evaluate((id) => {
    const element = globalThis.document.querySelector(`[data-testid="${id}"]`);
    return element === null ? null : globalThis.getComputedStyle(element).backgroundColor;
  }, testId);
}

async function expectBackground(device, testId, color, what, timeout = TIMEOUT) {
  let last = null;
  await eventually(
    `${device.id}: ${what}`,
    async () => {
      last = await background(device, testId);
      return last === color;
    },
    timeout,
  ).catch(() => {
    throw new Error(`${device.id}, ${what}: erwartet ${color}, gefunden ${JSON.stringify(last)}`);
  });
}

async function serverProfile(device) {
  const { tables } = await api(device, 'GET', '/v1/account/export');
  return tables.profiles?.[0] ?? null;
}

/** Stellung des Schalters „XP in Meldungen“; `null`, solange er nicht zu sehen ist. */
async function xpToastsOn(device) {
  if (!(await visible(device, 'profile-xp-toasts'))) {
    return null;
  }
  return device.page.getByTestId('profile-xp-toasts').locator('input').isChecked({ timeout: 2_000 }).catch(() => null);
}

async function openTab(device, tab) {
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

const passed = await runScenario(
  {
    name: 'profile',
    title: 'Profil',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 7,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step('Beide öffnen das Profil: Name aus der Anmeldung, seit einem Tag dabei, Yoru, Dezent, fünf Tage; Abmelden steht im Profil, nicht auf Home', async () => {
      await signInApp(a);
      await signInApp(b);
      if (await visible(a, 'sign-out')) {
        throw new Error('A: Auf Home steht kein Abmelden mehr');
      }
      for (const device of [a, b]) {
        await openTab(device, 'profile');
        await expectText(device, 'profile-name', exact(ACCOUNT), 'Name aus der Anmeldung', TIMEOUT);
        await expectText(device, 'profile-since', /^seit einem Tag dabei$/, 'Dauer');
        await expectText(device, 'profile-target-value', /^5 aktive Tage pro Woche$/, 'Wochenziel');
        await expectText(device, 'profile-intensity-text', /^XP, Stufen und der Episodentitel des Tages sind sichtbar\.$/, 'Dezent');
        await expectText(device, 'profile-account', exact(`Angemeldet als ${ACCOUNT}`), 'Konto');
        if ((await attribute(device, 'profile-world-yoru', 'aria-pressed')) !== 'true') {
          throw new Error(`${device.id}: Yoru ist gewählt`);
        }
        if (!(await visible(device, 'sign-out'))) {
          throw new Error(`${device.id}: Abmelden steht im Profil`);
        }
        await expectBackground(device, 'profile', YORU, 'Hintergrund in Yoru');
      }
    });

    await step(`A gibt den Namen „${NAME}“ ein und setzt das Wochenziel auf drei Tage: B zeigt beides, Home grüßt mit dem Namen, der Server hat die Spalten`, async () => {
      a.typed.add(NAME);
      await a.page.getByTestId('profile-name-input').fill(NAME);
      await a.page.getByTestId('profile-name-save').click();
      await expectText(a, 'profile-toast', /^Name gespeichert\.$/, 'Meldung');
      await expectText(a, 'profile-name', exact(NAME), 'Name auf A');
      await a.page.getByTestId('profile-target-minus').click();
      await expectText(a, 'profile-target-value', /^4 aktive Tage pro Woche$/, 'Wochenziel 4');
      await a.page.getByTestId('profile-target-minus').click();
      await expectText(a, 'profile-target-value', /^3 aktive Tage pro Woche$/, 'Wochenziel 3');
      await expectText(b, 'profile-name', exact(NAME), 'Name auf B', TIMEOUT);
      await expectText(b, 'profile-target-value', /^3 aktive Tage pro Woche$/, 'Wochenziel auf B', TIMEOUT);
      await openTab(b, 'home');
      await expectText(b, 'home-greeting', new RegExp(`, ${NAME}\\. `), 'Begrüßung mit Namen');
      await expectText(b, 'home-rhythm-text', /^0 von 3 Tagen geschafft\. Noch 3 Tage bis zum Wochenziel\.$/, 'Rhythmus mit drei Tagen');
      let profile = null;
      await eventually('Der Server hat Name und Wochenziel', async () => {
        profile = await serverProfile(a);
        return profile?.display_name === NAME && profile?.weekly_target === 3;
      });
    });

    await step('B erfasst auf Home eine Fitness-Quest und hakt sie ab; A stellt „Aus“ ein: B zeigt aktive Tage statt XP, keine Stufen, keinen Episodentitel', async () => {
      b.typed.add(QUEST);
      await b.page.getByTestId('home-capture').click({ timeout: TIMEOUT });
      await b.page.getByTestId('capture-input').pressSequentially(QUEST, { delay: 20 });
      await eventually('B erkennt einen Bereich', async () => ((await text(b, 'capture-lens')) ?? '') !== '', 5_000);
      await b.page.getByTestId('capture-submit').click();
      await b.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
      await b.page.getByTestId('capture-done').click();
      await b.page.getByTestId('home-main-card').locator('[data-testid^="home-check-"]').click({ timeout: TIMEOUT });
      await expectText(b, 'home-toast', /^Erledigt: Kniebeugen$/, 'Abgehakt');
      await expectText(b, 'home-week-FIT', /^10 XP$/, 'Balance in XP');
      await a.page.getByTestId('profile-intensity-off').click();
      await expectText(a, 'profile-toast', /^Intensität: Aus$/, 'Meldung');
      await expectText(b, 'home-week-FIT', /^1 Tag$/, 'Balance in Tagen', TIMEOUT);
      await expectGone(b, 'home-widget-levels', 'Stufen sind ausgeblendet');
      await expectGone(b, 'home-episode-title', 'Kein Episodentitel');
      await openTab(b, 'progress');
      await expectText(b, 'progress-days-FIT', /^1 aktiver Tag$/, 'Progress in aktiven Tagen');
      await expectText(b, 'progress-history-title', /^Development: aktive Tage pro Woche$/, 'Verlauf in aktiven Tagen');
      if ((await visible(b, 'progress-overall')) || (await visible(b, 'progress-radar'))) {
        throw new Error('B: Bei „Aus“ zeigt Progress weder Gesamtstufe noch Radar');
      }
      await eventually('Der Server hat die Intensität', async () => (await serverProfile(a))?.intensity === 'off');
    });

    await step('A stellt „Dezent“ ein: B zeigt wieder XP, Stufen und den Episodentitel', async () => {
      await a.page.getByTestId('profile-intensity-subtle').click();
      await expectText(b, 'progress-xp-FIT', /^10 von 400 XP, \+10 diese Woche$/, 'Progress in XP', TIMEOUT);
      await openTab(b, 'home');
      await expectText(b, 'home-week-FIT', /^10 XP$/, 'Balance wieder in XP');
      await b.page.getByTestId('home-widget-levels').waitFor({ timeout: 5_000 });
      await b.page.getByTestId('home-episode-title').waitFor({ timeout: 5_000 });
    });

    await step('„XP in Meldungen“ steht bei „Dezent“ und ist aus; A schaltet es ein: B zeigt es an, der Server hat die Spalte; bei „Voll“ und „Aus“ fehlt der Schalter', async () => {
      await eventually('A: Schalter steht da und ist aus', async () => (await xpToastsOn(a)) === false);
      await a.page.getByTestId('profile-xp-toasts').click();
      await expectText(a, 'profile-toast', /^XP in Meldungen: an$/, 'Meldung');
      await openTab(b, 'profile');
      await eventually('B: Schalter ist an', async () => (await xpToastsOn(b)) === true, TIMEOUT);
      await eventually('Der Server hat xp_toasts', async () => (await serverProfile(a))?.xp_toasts === true);
      await a.page.getByTestId('profile-intensity-full').click();
      await expectGone(a, 'profile-xp-toasts', 'Bei „Voll“ kein Schalter');
      await a.page.getByTestId('profile-intensity-off').click();
      await expectGone(a, 'profile-xp-toasts', 'Bei „Aus“ kein Schalter');
      await a.page.getByTestId('profile-intensity-subtle').click();
      await eventually('A: Bei „Dezent“ ist der Schalter wieder da und an', async () => (await xpToastsOn(a)) === true);
    });

    await step('A wählt Asa und lädt neu; B bleibt in Yoru mit Hinweis und wechselt mit „Jetzt wechseln“', async () => {
      await a.page.getByTestId('profile-world-asa').click();
      await expectBackground(a, 'profile', ASA, 'A in Asa nach dem Neuladen');
      await eventually('A: Asa ist gewählt', async () => (await attribute(a, 'profile-world-asa', 'aria-pressed')) === 'true', TIMEOUT);
      if (await visible(a, 'profile-world-hint')) {
        throw new Error('A: Ohne Unterschied steht kein Hinweis da');
      }
      await eventually('Der Server hat die Welt', async () => (await serverProfile(a))?.world === 'asa');
      await openTab(b, 'profile');
      await expectText(b, 'profile-world-hint', /^Im Profil steht Asa\. Hier gilt sie ab dem nächsten Start der App\.$/, 'Hinweis auf B', TIMEOUT);
      await expectBackground(b, 'profile', YORU, 'B noch in Yoru');
      await b.page.getByTestId('profile-world-apply').click();
      await expectBackground(b, 'profile', ASA, 'B in Asa nach „Jetzt wechseln“');
      await expectGone(b, 'profile-world-hint', 'Kein Hinweis mehr');
    });

    await step('B meldet sich im Profil ab: Keine Welt bleibt im Browser, die Anmeldung erscheint in Yoru', async () => {
      await eventually('Der Server hat die Quest von B', async () => {
        const { tables } = await api(b, 'GET', '/v1/account/export');
        return tables.quests.some((quest) => quest.title === 'Kniebeugen' && quest.status === 'done');
      });
      await b.signOut();
      const { localStorage } = await b.browserStorage();
      if (localStorage.includes('shinka.world')) {
        throw new Error(`B: Nach dem Abmelden liegt noch die Welt im Browser (${localStorage.join(', ')})`);
      }
      await expectBackground(b, 'sign-in', YORU, 'Anmeldung in Yoru');
    });
  },
);

process.exitCode = passed ? 0 : 1;
