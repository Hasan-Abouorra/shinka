#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 7, Teil 2 (ADR 0028): Raster, Abhaken und Tastenkürzel auf Home.
 * Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Testkonto. Geprüft wird
 * über die echte App, PowerSync und die API:
 * - Auf dem Desktop steht Home in einem Raster aus drei Spalten mit Widgets in drei Größen; nur dort
 *   lässt es sich anpassen.
 * - Abhaken auf Home erledigt die Quest auf beiden Geräten und beim Server; die nächste rückt nach.
 * - J und K wählen, X hakt ab, F startet Fokus und öffnet die Quest.
 * - Verschieben, Größe und Ausblenden landen in `profiles.home_layout`, gelten nach dem Neuladen und auf
 *   dem Smartphone; dort lässt sich ein Widget wieder einblenden; „Standard wiederherstellen“ setzt zurück.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/home-layout.mp4.
 */
import { TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-home-layout`;
const DESKTOP = { width: 1280, height: 800 };
const GAP = 18;

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).textContent({ timeout: 2_000 }).catch(() => null);
}

/** Wartet, bis ein Text passt; Home zeichnet nach dem Schreiben neu, sobald die Abfrage antwortet. */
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

async function visible(device, testId) {
  return device.page.getByTestId(testId).isVisible().catch(() => false);
}

async function box(device, testId) {
  const value = await device.page.getByTestId(testId).boundingBox();
  if (value === null) {
    throw new Error(`${device.id}: ${testId} ist nicht sichtbar`);
  }
  return value;
}

const near = (a, b) => Math.abs(a - b) <= 2;

async function current(device, testId) {
  return (await device.page.getByTestId(testId).getAttribute('aria-current', { timeout: 2_000 }).catch(() => null)) === 'true';
}

async function capture(device, input) {
  device.typed.add(input);
  await device.page.getByTestId('home-capture').click({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-input').pressSequentially(input, { delay: 20 });
  await eventually(`${device.id} erkennt einen Bereich`, async () => ((await text(device, 'capture-lens')) ?? '') !== '', 5_000);
  await device.page.getByTestId('capture-submit').click();
  await device.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-done').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

/** ID der Quest in einer Zeile von Home. */
async function rowId(device, prefix, title) {
  const testId = await device.page.locator(`[data-testid^="${prefix}"]`, { hasText: title }).first().getAttribute('data-testid', { timeout: TIMEOUT });
  return testId.slice(prefix.length);
}

/** Die ID der Hauptquest, über ihren Haken. */
async function mainId(device) {
  const testId = await device.page.getByTestId('home-main-card').locator('[data-testid^="home-check-"]').getAttribute('data-testid', { timeout: TIMEOUT });
  return testId.slice('home-check-'.length);
}

async function serverTables(device) {
  return (await api(device, 'GET', '/v1/account/export')).tables;
}

const passed = await runScenario(
  {
    name: 'home-layout',
    title: 'Raster, Abhaken und Tastenkürzel auf Home',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 9,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    let layoutOf = null;

    await step('Beide melden sich an; A zeigt ein Raster aus drei Spalten mit „Layout anpassen“, B eine Spalte ohne', async () => {
      await signInApp(a);
      await signInApp(b);
      await expectText(a, 'home-edit', /^Layout anpassen$/, 'Knopf zum Anpassen');
      if (await visible(b, 'home-edit')) {
        throw new Error('Auf dem Smartphone lässt sich das Raster nicht anpassen');
      }
      // Ohne Quests fehlen die Nebenquests; in Zeile 1 stehen Hauptquest (M) und Rhythmus (S).
      const main = await box(a, 'home-widget-main');
      const rhythm = await box(a, 'home-widget-rhythm');
      if (!near(main.y, rhythm.y) || !near(main.width, 2 * rhythm.width + GAP)) {
        throw new Error(`Hauptquest belegt zwei, Rhythmus eine Spalte derselben Zeile: ${JSON.stringify({ main, rhythm })}`);
      }
      const phone = await Promise.all(['home-widget-main', 'home-widget-rhythm'].map((id) => box(b, id)));
      if (!near(phone[0].x, phone[1].x) || !near(phone[0].width, phone[1].width) || phone[1].y <= phone[0].y) {
        throw new Error(`Auf dem Smartphone stehen die Widgets untereinander: ${JSON.stringify(phone)}`);
      }
    });

    await step('B erfasst über das Plus auf Home vier Quests; A zeigt Hauptquest und Nebenquests im Raster', async () => {
      for (const input of ['Steuer abgeben heute !!', 'Blumen giessen heute', 'Kniebeugen 3x10 heute', 'Wochenreview morgen']) {
        await capture(b, input);
      }
      await expectText(a, 'home-main-title', /^Steuer abgeben$/, 'Hauptquest auf A', TIMEOUT);
      await expectText(a, 'home-side-quests', /Blumen giessen.*Kniebeugen/, 'Nebenquests auf A', TIMEOUT);
      const main = await box(a, 'home-widget-main');
      const side = await box(a, 'home-widget-side');
      if (!near(main.y, side.y) || !near(main.width, 2 * side.width + GAP)) {
        throw new Error(`Nebenquests (S) stehen neben der Hauptquest (M): ${JSON.stringify({ main, side })}`);
      }
    });

    await step('B hakt die Hauptquest auf Home ab: „Blumen giessen“ rückt nach, auf beiden Geräten und beim Server', async () => {
      const id = await mainId(b);
      await b.page.getByTestId(`home-check-${id}`).click();
      await expectText(b, 'home-toast', /^Erledigt: Steuer abgeben$/, 'Meldung auf B');
      await expectText(b, 'home-main-title', /^Blumen giessen$/, 'Nächste Hauptquest auf B');
      await expectText(a, 'home-main-title', /^Blumen giessen$/, 'Nächste Hauptquest auf A', TIMEOUT);
      await eventually(
        'Der Server hat die erledigte Quest und ihr Ereignis',
        async () => {
          const tables = await serverTables(b);
          const quest = tables.quests.find((row) => row.id === id);
          const event = tables.events.find((row) => row.type === 'quest.completed' && row.payload.questId === id);
          return quest?.status === 'done' && event?.dedup_key === `quest.completed:${id}:once`;
        },
        TIMEOUT,
      );
    });

    await step('A wählt mit J und K und hakt mit X ab; die Auswahl geht an „Kniebeugen“, B sieht es', async () => {
      const side = await rowId(a, 'home-side-row-', 'Kniebeugen');
      await a.page.keyboard.press('j');
      await eventually('J wählt die Hauptquest', () => current(a, 'home-main-quest'), 2_000);
      await a.page.keyboard.press('j');
      await eventually('J wählt die Nebenquest', () => current(a, `home-side-row-${side}`), 2_000);
      if (await current(a, 'home-main-quest')) {
        throw new Error('Nur eine Quest ist gewählt');
      }
      await a.page.keyboard.press('k');
      await eventually('K wählt wieder die Hauptquest', () => current(a, 'home-main-quest'), 2_000);
      await a.page.keyboard.press('x');
      await expectText(a, 'home-toast', /^Erledigt: Blumen giessen$/, 'Meldung auf A');
      await expectText(a, 'home-main-title', /^Kniebeugen$/, 'Nächste Hauptquest auf A');
      await eventually('Die Auswahl rückt mit', () => current(a, 'home-main-quest'), 2_000);
      await expectText(b, 'home-main-title', /^Kniebeugen$/, 'Nächste Hauptquest auf B', TIMEOUT);
      if ((await b.page.getByTestId('home-side-quests').count()) !== 0) {
        throw new Error('Ohne weitere Quest für heute gibt es keine Nebenquests');
      }
    });

    await step('F startet 25 Minuten Fokus für „Kniebeugen“ und öffnet die Quest neben der Liste', async () => {
      await a.page.keyboard.press('f');
      await a.page.getByTestId('detail-close').waitFor({ timeout: TIMEOUT });
      await eventually('Die Details zeigen Kniebeugen', async () => (await a.page.getByTestId('detail-title').inputValue()) === 'Kniebeugen', 5_000);
      await expectText(a, 'focus-clock', /^2[45]:\d\d$/, 'Laufende Fokus-Uhr');
      await a.page.getByTestId('tab-home').click();
      await a.page.getByTestId('home-edit').waitFor({ timeout: TIMEOUT });
    });

    await step('A passt das Raster an: Rhythmus nach vorn, Balance auf L, Stufen ausblenden; der Server hat das Raster', async () => {
      await a.page.getByTestId('home-edit').click();
      await expectText(a, 'home-edit', /^Fertig$/, 'Anpassen läuft');
      // Beim Anpassen stehen auch die leeren Nebenquests da: Zweimal nach vorn bringt den Rhythmus vor die Hauptquest.
      await a.page.getByTestId('home-side-quests').waitFor({ timeout: 5_000 });
      await a.page.getByTestId('home-edit-rhythm-up').click();
      await eventually('Rhythmus steht neben der Hauptquest', async () => near((await box(a, 'home-widget-rhythm')).y, (await box(a, 'home-widget-main')).y), 5_000);
      await a.page.getByTestId('home-edit-rhythm-up').click();
      await eventually('Rhythmus steht vor der Hauptquest', async () => (await box(a, 'home-widget-rhythm')).x < (await box(a, 'home-widget-main')).x, 5_000);
      if (!(await a.page.getByTestId('home-edit-rhythm-up').isDisabled())) {
        throw new Error('Am Anfang geht es nicht weiter nach vorn');
      }
      await a.page.getByTestId('home-edit-balance-size').click();
      await expectText(a, 'home-edit-balance-size', /^Größe L$/, 'Größe der Balance');
      await a.page.getByTestId('home-edit-levels-hide').click();
      await a.page.getByTestId('home-show-levels').waitFor({ timeout: 5_000 });
      if ((await a.page.getByTestId('home-widget-levels').count()) !== 0) {
        throw new Error('Die Stufen sind ausgeblendet');
      }
      await a.page.getByTestId('home-edit').click();
      await expectText(a, 'home-edit', /^Layout anpassen$/, 'Anpassen beendet');
      const balance = await box(a, 'home-widget-balance');
      const upcoming = await box(a, 'home-widget-upcoming');
      if (!near(balance.width, 3 * upcoming.width + 2 * GAP)) {
        throw new Error(`Balance belegt alle drei Spalten: ${JSON.stringify({ balance, upcoming })}`);
      }
      await eventually(
        'Der Server hat das Raster',
        async () => {
          layoutOf = (await serverTables(a)).profiles[0]?.home_layout ?? null;
          return layoutOf?.hidden?.join() === 'levels' && layoutOf?.sizes?.balance === 3 && layoutOf?.order?.slice(0, 2).join() === 'rhythm,main';
        },
        TIMEOUT,
      ).catch(() => {
        throw new Error(`Raster beim Server: ${JSON.stringify(layoutOf)}`);
      });
    });

    await step('Das Raster gilt nach dem Neuladen auf A und auf dem Smartphone B, ohne die Stufen', async () => {
      await a.page.reload();
      await a.page.getByTestId('home-edit').waitFor({ timeout: TIMEOUT });
      await a.page.getByTestId('home-show-levels').waitFor({ timeout: TIMEOUT });
      if ((await box(a, 'home-widget-rhythm')).x >= (await box(a, 'home-widget-main')).x) {
        throw new Error('Nach dem Neuladen steht der Rhythmus nicht mehr vorn');
      }
      await b.page.getByTestId('home-show-levels').waitFor({ timeout: TIMEOUT });
      if ((await b.page.getByTestId('home-widget-levels').count()) !== 0) {
        throw new Error('B zeigt die ausgeblendeten Stufen');
      }
      if ((await box(b, 'home-widget-rhythm')).y >= (await box(b, 'home-widget-main')).y) {
        throw new Error('Auf B steht der Rhythmus nicht über der Hauptquest');
      }
    });

    await step('B blendet die Stufen wieder ein; A zeigt sie, ohne Leiste der ausgeblendeten', async () => {
      await b.page.getByTestId('home-show-levels').click();
      await b.page.getByTestId('home-widget-levels').waitFor({ timeout: 5_000 });
      await a.page.getByTestId('home-widget-levels').waitFor({ timeout: TIMEOUT });
      await eventually('A zeigt keine ausgeblendeten Widgets mehr', async () => (await a.page.getByTestId('home-hidden').count()) === 0, TIMEOUT);
    });

    await step('A stellt den Standard wieder her: Balance wieder M, beim Server kein eigenes Raster mehr', async () => {
      await a.page.getByTestId('home-edit').click();
      await a.page.getByTestId('home-edit-reset').click();
      await eventually('Balance belegt zwei Spalten', async () => near((await box(a, 'home-widget-balance')).width, 2 * (await box(a, 'home-widget-rhythm')).width + GAP), 5_000);
      const main = await box(a, 'home-widget-main');
      const rhythm = await box(a, 'home-widget-rhythm');
      if (!(rhythm.y > main.y + 1 || (near(rhythm.y, main.y) && rhythm.x > main.x))) {
        throw new Error(`Im Standard steht die Hauptquest vor dem Rhythmus: ${JSON.stringify({ main, rhythm })}`);
      }
      if ((await a.page.getByTestId('home-edit-reset').count()) !== 0) {
        throw new Error('Im Standard gibt es nichts wiederherzustellen');
      }
      await a.page.getByTestId('home-edit').click();
      await eventually(
        'Der Server hat kein eigenes Raster mehr',
        async () => {
          const [profile] = (await serverTables(a)).profiles;
          return profile !== undefined && profile.home_layout === null;
        },
        TIMEOUT,
      );
      await eventually('B zeigt die Hauptquest wieder vor dem Rhythmus', async () => (await box(b, 'home-widget-main')).y < (await box(b, 'home-widget-rhythm')).y, TIMEOUT);
    });
  },
);

process.exitCode = passed ? 0 : 1;
