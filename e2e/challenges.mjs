#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 6 (ADR 0034): Herausforderungen und Combo-Zähler. Gerät A ist ein
 * Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Testkonto. Geprüft wird über die echte App,
 * PowerSync und die API:
 * - Ein neues Konto sieht in Explore keine Herausforderungen, mit Erklärung.
 * - Nach Daten eines dritten Geräts in vier Bereichen zeigen beide Geräte dieselben drei Herausforderungen mit Grund.
 * - Annehmen legt eine Quest für heute an, auch auf dem anderen Gerät; das Anpassungs-Log zeigt keine
 *   Herausforderung. „Nicht interessiert“ und Rückgängig gelten auf beiden Geräten.
 * - Der Combo-Zähler erscheint nur bei „Voll“ und fällt nach „Nochmal“ weg.
 * - Bei „Anpassung durch die App: Aus“ gibt es keine Herausforderungen.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/challenges.mp4.
 */
import { TIMEOUT, eventually, pause, runScenario } from './harness.mjs';
import { challengeSeed } from './challenges-seed.mjs';
import { upload } from './explore-seed.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-challenge`;
const DESKTOP = { width: 1280, height: 800 };
const CARD = '[data-testid^="explore-challenge-challenge."]';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).first().textContent({ timeout: 2_000 }).catch(() => null);
}

async function expectText(device, testId, pattern, what, timeout = TIMEOUT) {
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

async function openTab(device, tab) {
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

function todayOf(device) {
  return device.page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  });
}

/** Schlüssel der sichtbaren Herausforderungen, in ihrer Reihenfolge. */
function shownKeys(device) {
  return device.page
    .locator(CARD)
    .evaluateAll((nodes) => nodes.filter((node) => node.offsetParent !== null).map((node) => node.dataset.testid.replace('explore-challenge-', '')));
}

async function questTitles(device) {
  return device.page
    .locator('[data-testid^="quest-title-"]')
    .evaluateAll((nodes) => nodes.filter((node) => node.offsetParent !== null).map((node) => node.textContent));
}

/** Umdrehen und bewerten; wartet, bis die Lens die Bewertung zählt. */
async function rate(device, rating) {
  const before = Number(await text(device, 'language-ring-done'));
  await device.page.getByTestId('language-card').click();
  await device.page.getByTestId('language-card-back').waitFor({ timeout: 5_000 });
  await device.page.getByTestId(`language-rate-${rating}`).click();
  await eventually(`${device.id} zählt die Bewertung`, async () => Number(await text(device, 'language-ring-done')) === before + 1, 5_000);
}

async function openQuest(device, id) {
  await openTab(device, 'quests');
  await device.page.getByTestId(`quest-open-${id}`).click({ timeout: TIMEOUT });
  await device.page.getByTestId('language-lens').waitFor({ timeout: TIMEOUT });
}

const passed = await runScenario(
  {
    name: 'challenges',
    title: 'Herausforderungen und Combo-Zähler',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 7,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    let today = '';
    let seed = null;
    let keys = [];

    await step('Ein neues Konto sieht in Explore keine Herausforderungen, mit Erklärung', async () => {
      await signInApp(a);
      await signInApp(b);
      today = await todayOf(a);
      for (const device of [a, b]) {
        await openTab(device, 'explore');
        await expectText(device, 'explore-challenges-empty', /^Noch keine Herausforderungen\./, 'leer');
      }
    });

    await step('Ein drittes Gerät lädt vier Themen hoch: Beide Geräte zeigen dieselben drei Herausforderungen mit Grund', async () => {
      seed = challengeSeed(today, (await a.session()).deviceId);
      await upload(a, seed.operations);
      // PowerSync übernimmt nur ganze Prüfpunkte: Zeigt der Stern von Weimar seinen Tag, ist alles davor angekommen.
      // Vorher könnte die Auswahl noch wechseln, etwa solange Karten fehlen.
      await eventually(
        'A hat alle Daten des dritten Geräts',
        async () => ((await a.page.getByTestId(`explore-star-${seed.ids.weimar}`).getAttribute('aria-label', { timeout: 1_000 }).catch(() => null)) ?? '').endsWith('ein aktiver Tag'),
        TIMEOUT,
      );
      await eventually('A zeigt drei Herausforderungen', async () => (keys = await shownKeys(a)).length === 3, TIMEOUT).catch(() => {
        throw new Error(`A: ${JSON.stringify(keys)} statt drei Herausforderungen`);
      });
      let other = [];
      await eventually('B zeigt dieselben drei', async () => JSON.stringify((other = await shownKeys(b))) === JSON.stringify(keys), TIMEOUT).catch(() => {
        throw new Error(`B: ${JSON.stringify(other)} statt ${JSON.stringify(keys)}`);
      });
      for (const key of keys) {
        const expected = seed.expected[key];
        if (expected === undefined) {
          throw new Error(`Unerwartete Herausforderung ${key}`);
        }
        for (const device of [a, b]) {
          await expectText(device, `explore-challenge-name-${key}`, exact(expected.title), 'Name');
          await expectText(device, `explore-challenge-why-${key}`, exact(expected.reason), 'Grund');
        }
      }
    });

    await step('A nimmt die erste an: Die Quest für heute steht auch auf B in der Liste; das Anpassungs-Log bleibt leer', async () => {
      const key = keys[0];
      await a.page.getByTestId(`explore-challenge-accept-${key}`).click();
      for (const device of [a, b]) {
        await expectText(device, `explore-challenge-result-${key}`, /^Als Quest für heute angelegt\.$/, 'angenommen');
      }
      await openTab(b, 'quests');
      let titles = [];
      await eventually('B zeigt die neue Quest', async () => (titles = await questTitles(b)).includes(seed.expected[key].title), TIMEOUT).catch(() => {
        throw new Error(`B: Quests ${JSON.stringify(titles)} ohne „${seed.expected[key].title}“`);
      });
      await openTab(b, 'profile');
      await expectText(b, 'profile-adapt-empty', /^Noch keine Anpassungen\./, 'Log ohne Herausforderung');
      await openTab(b, 'explore');
    });

    await step('B blendet die zweite aus; A sieht das und nimmt es zurück: auf beiden wieder offen', async () => {
      const key = keys[1];
      await b.page.getByTestId(`explore-challenge-skip-${key}`).click();
      for (const device of [b, a]) {
        await expectText(device, `explore-challenge-result-${key}`, /^Ausgeblendet\. Ähnliches schlage ich seltener vor\.$/, 'ausgeblendet');
      }
      await a.page.getByTestId(`explore-challenge-undo-${key}`).click();
      for (const device of [a, b]) {
        await device.page.getByTestId(`explore-challenge-accept-${key}`).waitFor({ timeout: TIMEOUT });
      }
    });

    await step('A nimmt die Annahme zurück: Die Herausforderung ist wieder offen, die Quest verschwindet auf B', async () => {
      const key = keys[0];
      await a.page.getByTestId(`explore-challenge-undo-${key}`).click();
      await a.page.getByTestId(`explore-challenge-accept-${key}`).waitFor({ timeout: TIMEOUT });
      await openTab(b, 'quests');
      await eventually('B zeigt die Quest nicht mehr', async () => !(await questTitles(b)).includes(seed.expected[key].title), TIMEOUT);
      await openTab(b, 'explore');
      await b.page.getByTestId(`explore-challenge-accept-${key}`).waitFor({ timeout: TIMEOUT });
    });

    await step('Bei „Dezent“ kein Combo-Zähler; bei „Voll“ „Combo ×2“ nach zwei richtigen Antworten, nach „Nochmal“ weg', async () => {
      await openQuest(b, seed.ids.daily);
      await rate(b, 3);
      await rate(b, 3);
      if ((await b.page.getByTestId('language-combo').count()) !== 0) {
        throw new Error('B: Combo-Zähler bei „Dezent“');
      }
      await b.page.getByTestId('detail-back').click();
      await openTab(b, 'profile');
      await b.page.getByTestId('profile-intensity-full').click();
      await openQuest(b, seed.ids.daily);
      await rate(b, 3);
      if ((await b.page.getByTestId('language-combo').count()) !== 0) {
        throw new Error('B: Combo-Zähler schon nach einer Antwort');
      }
      await rate(b, 4);
      await expectText(b, 'language-combo', /^Combo ×2$/, 'Combo nach zwei');
      await rate(b, 1);
      await eventually('B: Combo nach „Nochmal“ weg', async () => (await b.page.getByTestId('language-combo').count()) === 0, 5_000);
      await b.page.getByTestId('detail-back').click();
    });

    await step('„Anpassung durch die App: Aus“ blendet die Herausforderungen auf beiden Geräten aus, mit Erklärung', async () => {
      await openTab(a, 'profile');
      await a.page.getByTestId('profile-adapt-mode-off').click();
      for (const device of [a, b]) {
        await openTab(device, 'explore');
        await expectText(device, 'explore-challenges-off', /^Aus, weil „Anpassung durch die App“ im Profil auf „Aus“ steht\./, 'aus');
        if ((await shownKeys(device)).length !== 0) {
          throw new Error(`${device.id}: Herausforderungen trotz „Aus“`);
        }
      }
    });
  },
);

process.exit(passed ? 0 : 1);
