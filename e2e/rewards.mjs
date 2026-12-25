#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 9, Teil 5 (ADR 0040): Belohnungen aus Kampagnen. Gerät A ist ein Smartphone,
 * Gerät B ein Desktop-Browser, beide mit demselben Testkonto; ein drittes Gerät lädt zwei Kampagnen hoch. Geprüft wird
 * über die echte App, PowerSync und die API:
 * - Ohne abgeschlossene Kampagne gibt es weder Emblem noch Titel noch Lichtmotiv.
 * - Eine abgeschlossene Kampagne bringt auf beiden Geräten ihr Emblem, den Titel ihres Bereichs und sein Licht.
 * - Titel und Lichtmotiv wählt ein Gerät, das andere zeigt sie; die Wahl liegt beim Server.
 * - Wieder geöffnet, fällt eine gewählte Belohnung auf den Standard zurück; abgeschlossen ist sie wieder da.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter e2e/out/rewards.mp4.
 */
import { upload, uuidV7 } from './explore-seed.mjs';
import { TIMEOUT, api, eventually, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-belohnungen`;
const DESKTOP = { width: 1280, height: 800 };
const BENCH = '100 kg Bankdrücken';
const SPANISH = 'Spanisch B1';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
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

/** Schließt Details und Kampagne, bis die Tabs wieder vorn sind, und öffnet dann einen Tab. */
async function openTab(device, tab) {
  await eventually(`${device.id} kommt zurück zu den Tabs`, async () => {
    for (const back of ['detail-back', 'mission-back', 'campaign-back']) {
      if (await visible(device, back)) {
        await shown(device, back).click();
        return false;
      }
    }
    return true;
  });
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

function card(device, title) {
  return device.page.locator('[data-testid^="campaign-card-"]:not([data-testid$="-line"]):not([data-testid$="-bar"])', { hasText: title }).first();
}

async function openCampaign(device, title) {
  await openTab(device, 'quests');
  await card(device, title).click({ timeout: TIMEOUT });
  await device.page.getByTestId('campaign-back').waitFor({ timeout: TIMEOUT });
}

async function emblemTitles(device) {
  return device.page.locator('[data-testid^="progress-emblem-name-"] >> visible=true').allTextContents();
}

async function expectEmblems(device, expected) {
  await openTab(device, 'progress');
  let last = null;
  await eventually(`${device.id}: Embleme ${JSON.stringify(expected)}`, async () => {
    last = await emblemTitles(device);
    return JSON.stringify(last) === JSON.stringify(expected);
  }).catch((error) => {
    throw new Error(`${error.message}; zuletzt ${JSON.stringify(last)}`);
  });
}

async function expectIdentity(device, pattern) {
  await openTab(device, 'progress');
  await expectText(device, 'progress-identity', pattern, 'Titel im Statusfenster');
}

async function expectLight(device, stat) {
  await openTab(device, 'home');
  await device.page.getByTestId('home').waitFor({ timeout: TIMEOUT });
  await eventually(`${device.id}: Lichtmotiv ${stat ?? 'keins'}`, async () => {
    const lights = await device.page.locator('[data-testid^="home-light-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')));
    return JSON.stringify(lights) === JSON.stringify(stat === null ? [] : [`home-light-${stat}`]);
  });
}

async function serverProfile(device) {
  return (await api(device, 'GET', '/v1/account/export')).tables.profiles[0] ?? null;
}

function rewardSeed(deviceId) {
  let counter = 0;
  const now = Date.now();
  const lww = (table, data) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id: uuidV7(now + counter), data: { ...data, field_versions: { '*': stamp } } };
  };
  return [lww('campaigns', { title: BENCH, stat: 'FIT', status: 'done' }), lww('campaigns', { title: SPANISH, stat: 'LNG' })];
}

const passed = await runScenario(
  {
    name: 'rewards',
    title: 'Belohnungen aus Kampagnen',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 5,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step('Ohne abgeschlossene Kampagne: keine Embleme, keine Belohnungen im Profil, kein Lichtmotiv auf Home', async () => {
      await signInApp(a);
      await signInApp(b);
      for (const device of [a, b]) {
        await openTab(device, 'progress');
        await expectText(device, 'progress-emblems-empty', /^Schließ eine Kampagne ab;/, 'keine Embleme');
        await openTab(device, 'profile');
        await expectText(device, 'profile-rewards-empty', /^Noch keine Belohnungen\./, 'keine Belohnungen');
        await expectLight(device, null);
      }
    });

    await step(`Ein drittes Gerät lädt „${BENCH}“ (abgeschlossen) und „${SPANISH}“ hoch: Emblem, „Der Unermüdliche“ und das Licht der Schmiede auf beiden Geräten`, async () => {
      await upload(a, rewardSeed((await a.session()).deviceId));
      for (const device of [a, b]) {
        await expectEmblems(device, [BENCH]);
        await expectIdentity(device, /Titel „Der Unermüdliche“$/);
        await openTab(device, 'profile');
        await shown(device, 'profile-title-FIT').waitFor({ timeout: TIMEOUT });
        await shown(device, 'profile-light-FIT').waitFor({ timeout: TIMEOUT });
        if ((await shown(device, 'profile-title-auto').getAttribute('aria-checked')) !== 'true') {
          throw new Error(`${device.id}: „Automatisch“ ist nicht gewählt`);
        }
        await expectText(device, 'profile-title-current', /^Im Statusfenster: „Der Unermüdliche“$/, 'Titel im Profil');
      }
    });

    await step(`A schließt „${SPANISH}“ ab; B wählt „Der Vielsprachige“ und das Licht der Schmiede: A zeigt beides, der Server hat die Wahl`, async () => {
      await openCampaign(a, SPANISH);
      await shown(a, 'campaign-complete').click();
      await expectText(a, 'campaign-done', /^Abgeschlossen\./, 'abgeschlossen');
      await expectEmblems(b, [BENCH, SPANISH]);
      await openTab(b, 'profile');
      await shown(b, 'profile-title-LNG').click({ timeout: TIMEOUT });
      // Während des Speicherns sind die Knöpfe gesperrt; erst danach das Licht wählen.
      await eventually('B hat den Titel gewählt', async () => (await shown(b, 'profile-title-LNG').getAttribute('aria-checked')) === 'true');
      await shown(b, 'profile-light-FIT').click();
      await eventually('B hat das Licht gewählt', async () => (await shown(b, 'profile-light-FIT').getAttribute('aria-checked')) === 'true');
      await expectIdentity(a, /Titel „Der Vielsprachige“$/);
      await expectLight(a, 'FIT');
      await eventually('Der Server hat Titel und Lichtmotiv', async () => {
        const profile = await serverProfile(b);
        return profile?.title_key === 'LNG' && profile?.light_key === 'FIT';
      });
    });

    await step(`A öffnet „${BENCH}“ wieder: Das Licht ist weg, „Keins“ gilt; der Titel bleibt, Emblem nur noch für „${SPANISH}“`, async () => {
      await openCampaign(a, BENCH);
      await shown(a, 'campaign-reopen').click();
      await expectLight(a, null);
      for (const device of [b, a]) {
        await expectEmblems(device, [SPANISH]);
        await expectIdentity(device, /Titel „Der Vielsprachige“$/);
        await openTab(device, 'profile');
        await eventually(`${device.id}: kein Licht der Schmiede mehr`, async () => !(await visible(device, 'profile-light-FIT')));
        if ((await shown(device, 'profile-light-none').getAttribute('aria-checked')) !== 'true') {
          throw new Error(`${device.id}: „Keins“ ist nicht gewählt`);
        }
      }
      if ((await serverProfile(a))?.light_key !== 'FIT') {
        throw new Error('Die Wahl beim Server bleibt, bis jemand eine andere trifft');
      }
    });

    await step(`B schließt „${BENCH}“ wieder ab: Das gewählte Licht der Schmiede ist auf A zurück`, async () => {
      await openCampaign(b, BENCH);
      await shown(b, 'campaign-complete').click();
      await expectLight(a, 'FIT');
      await expectEmblems(b, [BENCH, SPANISH]);
    });
  },
);

process.exit(passed ? 0 : 1);
