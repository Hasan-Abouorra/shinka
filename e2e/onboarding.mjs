#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 10 (ADR 0041): Kaltstart mit Onboarding. Gerät A ist ein Smartphone, Gerät B
 * ein Desktop-Browser. Geprüft wird über die echte App, PowerSync und die API:
 * - Ein neues Konto sieht auf beiden Geräten die Karte „Willkommen“.
 * - A richtet ein: Interessen, Wochenrhythmus, „Voll“ und Asa; die gewählten Starter-Quests entstehen, die Sprache
 *   führt zu ihrem Formular, und die neue Welt gilt im Browser sofort.
 * - B zeigt Quests und Einstellungen, die Karte ist dort weg, der Server hat die Antworten.
 * - Ein zweites Konto antwortet „Später“; bei einem dritten verschwindet die Karte, sobald es eine Quest gibt.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter e2e/out/onboarding.mp4.
 */
import { upload, uuidV7 } from './explore-seed.mjs';
import { TIMEOUT, api, eventually, runScenario } from './harness.mjs';

const RUN = Date.now().toString(36);
const ACCOUNT = `e2e-${RUN}-kaltstart`;
const LATER = `e2e-${RUN}-spaeter`;
const BUSY = `e2e-${RUN}-mit-quest`;
const DESKTOP = { width: 1280, height: 800 };
/** Hintergrund von Asa, wie ihn der Browser meldet. */
const ASA_BACKGROUND = 'rgb(243, 245, 250)';

async function signInApp(device, account) {
  await device.page.getByTestId('login-name').pressSequentially(account, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
}

function shown(device, testId) {
  return device.page.locator(`[data-testid="${testId}"] >> visible=true`).first();
}

async function visible(device, testId) {
  return (await shown(device, testId).count().catch(() => 0)) > 0;
}

async function text(device, testId) {
  return shown(device, testId).textContent({ timeout: 2_000 }).catch(() => null);
}

async function expectText(device, testId, pattern, what, timeout = TIMEOUT) {
  let last = null;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    last = await text(device, testId);
    if (pattern.test(last ?? '')) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${device.id}, ${what}: erwartet ${pattern}, gefunden ${JSON.stringify(last)}`);
}

async function openTab(device, tab) {
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

async function expectWelcome(device, present) {
  await openTab(device, 'home');
  await eventually(`${device.id}: Karte „Willkommen“ ${present ? 'da' : 'weg'}`, async () => (await visible(device, 'home-welcome')) === present);
}

async function questTitles(device) {
  return device.page.locator('[data-testid^="quest-title-"] >> visible=true').allTextContents();
}

async function serverProfile(device) {
  return (await api(device, 'GET', '/v1/account/export')).tables.profiles[0] ?? null;
}

async function next(device) {
  await shown(device, 'onboarding-next').click();
}

const passed = await runScenario(
  {
    name: 'onboarding',
    title: 'Kaltstart mit Onboarding',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, zuerst mit demselben neuen Konto',
    steps: 5,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step('Ein neues Konto: Beide Geräte zeigen auf Home die Karte „Willkommen“', async () => {
      await signInApp(a, ACCOUNT);
      await signInApp(b, ACCOUNT);
      for (const device of [a, b]) {
        await expectWelcome(device, true);
      }
    });

    await step('A richtet ein: Fitness, Wissen und Japanisch, 4 Tage, „Voll“, Asa, ohne „Pull“; danach das Formular der Sprache, Home in Asa ohne Karte', async () => {
      await shown(a, 'home-welcome-start').click();
      await expectText(a, 'onboarding-progress', /^Schritt 1 von 5: Interessen$/, 'erster Schritt');
      for (const stat of ['FIT', 'KNW', 'LNG']) {
        await shown(a, `onboarding-interest-${stat}`).click();
      }
      a.typed.add('Japanisch');
      await shown(a, 'onboarding-language').pressSequentially('Japanisch', { delay: 15 });
      await next(a);
      await expectText(a, 'onboarding-target-value', /^5 aktive Tage pro Woche$/, 'vorgewählt fünf Tage');
      await shown(a, 'onboarding-target-minus').click();
      await expectText(a, 'onboarding-target-value', /^4 aktive Tage pro Woche$/, 'vier Tage');
      await next(a);
      await shown(a, 'onboarding-intensity-full').click();
      await next(a);
      await shown(a, 'onboarding-world-asa').click();
      await next(a);
      for (const key of ['fit-push', 'fit-pull', 'fit-legs', 'lng-cards', 'knw-reading']) {
        await shown(a, `onboarding-starter-${key}`).waitFor({ timeout: TIMEOUT });
      }
      if (await visible(a, 'onboarding-starter-grw-meditation')) {
        throw new Error('A: Vorschlag für Rituale ohne das Interesse');
      }
      await shown(a, 'onboarding-starter-fit-pull').click();
      if ((await shown(a, 'onboarding-starter-fit-pull').getAttribute('aria-checked')) !== 'false') {
        throw new Error('A: „Pull“ ist noch gewählt');
      }
      await shown(a, 'onboarding-finish').click();
      // Asa gilt im Browser sofort: Die Seite lädt mit dem Formular der neuen Sprache neu.
      await a.page.getByTestId('language-name').waitFor({ timeout: TIMEOUT });
      await eventually('A zeigt das Formular mit Japanisch und 20 Karten', async () => {
        const name = await a.page.getByTestId('language-name').inputValue().catch(() => '');
        const cards = await a.page.getByTestId('language-cards').inputValue().catch(() => '');
        return name === 'Japanisch' && cards === '20';
      });
      await shown(a, 'language-close').click();
      await expectWelcome(a, false);
      let background = null;
      await eventually('A zeigt Home in Asa', async () => {
        background = await a.page.evaluate(() => {
          const home = globalThis.document.querySelector('[data-testid="home"]');
          return home === null ? null : globalThis.getComputedStyle(home).backgroundColor;
        });
        return background === ASA_BACKGROUND;
      }).catch(() => {
        throw new Error(`A: Hintergrund ${JSON.stringify(background)} statt Asa`);
      });
    });

    await step('B: Die Karte ist weg; Bankdrücken, Kniebeugen und die Leseliste sind da, Rudern nicht; Profil mit 4 Tagen und „Voll“; der Server hat die Antworten', async () => {
      await expectWelcome(b, false);
      await openTab(b, 'quests');
      await eventually('B zeigt die Starter-Quests', async () => {
        const titles = await questTitles(b);
        return ['Bankdrücken', 'Kniebeugen', 'Was will ich als Nächstes lesen?'].every((title) => titles.includes(title)) && !titles.includes('Rudern');
      });
      await openTab(b, 'profile');
      await expectText(b, 'profile-target-value', /^4 aktive Tage pro Woche$/, 'Wochenziel');
      if ((await shown(b, 'profile-intensity-full').getAttribute('aria-checked')) !== 'true') {
        throw new Error('B: „Voll“ ist nicht gewählt');
      }
      await expectText(b, 'profile-world-hint', /^Im Profil steht Asa\./, 'Hinweis auf Asa');
      await eventually('Der Server hat die Antworten', async () => {
        const profile = await serverProfile(b);
        return profile?.onboarding === 'done' && profile.weekly_target === 4 && profile.intensity === 'full' && profile.world === 'asa';
      });
    });

    await step('B meldet sich mit einem zweiten neuen Konto an und antwortet „Später“: Die Karte bleibt auch nach dem Neuladen weg', async () => {
      await openTab(b, 'profile');
      await b.signOut();
      await signInApp(b, LATER);
      await expectWelcome(b, true);
      await shown(b, 'home-welcome-later').click();
      await expectWelcome(b, false);
      await eventually('Der Server hat „Später“', async () => (await serverProfile(b))?.onboarding === 'later');
      await b.page.reload();
      await b.page.getByTestId('tab-home').waitFor({ timeout: TIMEOUT });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await expectWelcome(b, false);
    });

    await step('Ein drittes neues Konto: Die Karte verschwindet, sobald ein anderes Gerät eine Quest hochlädt, ohne Antwort beim Server', async () => {
      await openTab(b, 'profile');
      await b.signOut();
      await signInApp(b, BUSY);
      await expectWelcome(b, true);
      const { deviceId } = await b.session();
      const stamp = `${String(Date.now()).padStart(15, '0')}-00001-${deviceId}`;
      await upload(b, [
        {
          op: 'PUT',
          table: 'quests',
          id: uuidV7(),
          data: { title: 'Quest von woanders', lens: 'general', status: 'open', priority: 0, tags: [], payload: { v: 1 }, payload_version: 1, field_versions: { '*': stamp } },
        },
      ]);
      await expectWelcome(b, false);
      const answer = (await serverProfile(b))?.onboarding ?? null;
      if (answer !== null) {
        throw new Error('Ohne Antwort hat der Server trotzdem eine');
      }
    });
  },
);

process.exit(passed ? 0 : 1);
