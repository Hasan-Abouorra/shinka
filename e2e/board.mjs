#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 4, Teil 2 (ADR 0021): Gerät A ist ein Desktop-Browser, Gerät B
 * ein Smartphone, beide mit demselben Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - Seitenleiste, geteilte Ansicht und Befehlspalette mit Strg+K legen Quests mit Typerkennung an.
 * - J wählt eine Quest, die Details stehen rechts.
 * - Ziehen auf dem Board ändert den Status; der Server nimmt die Status aus V2 an, B sieht sie.
 * - B wählt den Status in den Details; A sieht ihn auf dem Board.
 * - Nach „Fertig“ ziehen hakt ab und bringt XP; zurück und wieder nach „Fertig“ zählt nicht doppelt.
 * - Die Palette findet eine Quest, X hakt sie ab; die Seitenleiste zählt die heute erledigten.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/board.mp4.
 */
import { TIMEOUT, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-board`;
const DESKTOP = { width: 1280, height: 800 };

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('tab-quests').click();
}

function card(device, title) {
  return device.page.locator('[data-testid^="board-card-"]', { hasText: title }).first();
}

async function columnHas(device, status, title) {
  return (await device.page.getByTestId(`board-column-${status}`).textContent({ timeout: 2_000 }).catch(() => '')).includes(title);
}

/** Zieht eine Karte mit der Maus in eine andere Spalte, wie ein Mensch: erst ein Stück, dann zum Ziel. */
async function drag(device, title, status) {
  const from = await card(device, title).boundingBox();
  const to = await device.page.getByTestId(`board-column-${status}`).boundingBox();
  if (from === null || to === null) {
    throw new Error(`Karte „${title}“ oder Spalte ${status} nicht sichtbar`);
  }
  await device.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await device.page.mouse.down();
  await device.page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 4, { steps: 4 });
  await device.page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 16 });
  await device.page.mouse.up();
  await eventually(`${device.id} zeigt „${title}“ unter ${status}`, () => columnHas(device, status, title), 5_000);
}

async function palette(device, text, entry) {
  device.typed.add(text);
  await device.page.getByTestId('palette-input').pressSequentially(text, { delay: 20 });
  await device.page.getByTestId(`palette-item-${entry}`).waitFor({ timeout: 5_000 });
}

async function xpOf(device, stat) {
  return device.text(`home-xp-${stat}`);
}

const passed = await runScenario(
  {
    name: 'board',
    title: 'Board, Desktop und Befehlspalette',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 8,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step('Beide melden sich an; A zeigt Seitenleiste und geteilte Ansicht, B die Tab-Leiste', async () => {
      await signInApp(a);
      await a.page.getByTestId('sidebar').waitFor({ timeout: TIMEOUT });
      await a.page.getByTestId('split-placeholder').waitFor({ timeout: TIMEOUT });
      await signInApp(b);
      await b.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
    });

    await step('A legt mit Strg+K zwei Quests an: „Bug: Token-Refresh offline !!“ und „Push Day morgen“', async () => {
      await a.page.keyboard.press('Control+k');
      await a.page.getByTestId('palette').waitFor({ timeout: 5_000 });
      await palette(a, 'Bug: Token-Refresh offline !!', 'create-dev');
      await a.page.keyboard.press('Enter');
      await eventually('A meldet die Entwicklung-Quest', async () => /als Entwicklung-Quest/.test(await a.text('palette-message')));
      await palette(a, 'Push Day morgen', 'create-fitness');
      await a.page.keyboard.press('Enter');
      await eventually('A meldet die Fitness-Quest', async () => /„Push Day“ liegt jetzt als Fitness-Quest/.test(await a.text('palette-message')));
      await a.page.keyboard.press('Escape');
      await a.page.getByTestId('palette').waitFor({ state: 'detached', timeout: 5_000 });
      await eventually('B zeigt beide Quests', async () => {
        const titles = await b.titles();
        return titles.includes('Bug: Token-Refresh offline') && titles.includes('Push Day');
      });
    });

    await step('A wählt mit J die erste Quest der Liste; ihre Details stehen rechts', async () => {
      await a.page.keyboard.press('j');
      await a.page.getByTestId('details-pane').waitFor({ timeout: 5_000 });
      await eventually('A zeigt „Push Day“ rechts', async () => (await a.page.getByTestId('detail-title').inputValue()) === 'Push Day');
    });

    await step('A zieht „Push Day“ im Board nach Aktiv; B zeigt die Karte unter Aktiv', async () => {
      await a.page.getByTestId('detail-close').click();
      await a.page.getByTestId('view-board').click();
      await card(a, 'Push Day').waitFor({ timeout: 5_000 });
      await drag(a, 'Push Day', 'active');
      await b.page.getByTestId('view-board').click();
      await eventually('B zeigt „Push Day“ unter Aktiv', () => columnHas(b, 'active', 'Push Day'));
    });

    await step('B stellt „Push Day“ in den Details auf Review; A zeigt die Karte unter Review', async () => {
      await card(b, 'Push Day').click();
      await b.page.getByTestId('detail-stage-review').click();
      await eventually('B zeigt Review als Status', async () => (await b.page.getByTestId('detail-stage-review').getAttribute('aria-checked')) === 'true');
      await b.page.getByTestId('detail-back').click();
      await eventually('A zeigt „Push Day“ unter Review', () => columnHas(a, 'review', 'Push Day'));
    });

    await step('A zieht „Push Day“ nach Fertig: Das hakt ab, B zeigt 10 XP für Fitness', async () => {
      await drag(a, 'Push Day', 'done');
      await b.page.getByTestId('tab-home').click();
      await eventually('B zeigt 10 XP für Fitness', async () => /\b10 XP/.test(await xpOf(b, 'FIT')));
    });

    await step('A zieht „Push Day“ zurück nach Aktiv und wieder nach Fertig; B zeigt weiter 10 XP', async () => {
      await drag(a, 'Push Day', 'active');
      await drag(a, 'Push Day', 'done');
      await b.page.getByTestId('tab-quests').click();
      await eventually('B zeigt „Push Day“ wieder unter Fertig', () => columnHas(b, 'done', 'Push Day'));
      await b.page.getByTestId('tab-home').click();
      // Etwas warten: Ein doppeltes Ereignis käme mit demselben Abgleich an.
      await pause(3_000);
      const xp = await xpOf(b, 'FIT');
      if (!/\b10 XP/.test(xp)) {
        throw new Error(`Fitness zeigt ${xp} statt 10 XP`);
      }
    });

    await step('A findet „Bug“ über die Palette und hakt mit X ab; Heute zeigt 2 von 2, B 10 XP für Entwicklung', async () => {
      await a.page.keyboard.press('Control+k');
      await a.page.getByTestId('palette').waitFor({ timeout: 5_000 });
      const id = await a.page.locator('[data-testid^="board-card-"]', { hasText: 'Token-Refresh' }).first().getAttribute('data-testid');
      const entry = `palette-item-open-${id.replace('board-card-', '')}`;
      await palette(a, 'token', entry.replace('palette-item-', ''));
      // Erster Eintrag ist „Als … anlegen“; die Pfeiltaste wählt die gefundene Quest.
      await a.page.keyboard.press('ArrowDown');
      // Der gewählte Eintrag trägt `aria-current`; `aria-selected` ist an Knöpfen nicht erlaubt (ADR 0042).
      await eventually('A hebt die gefundene Quest hervor', async () => (await a.page.getByTestId(entry).getAttribute('aria-current')) === 'true', 5_000);
      await a.page.keyboard.press('Enter');
      await eventually('A zeigt den Bug rechts', async () => (await a.page.getByTestId('detail-title').inputValue()) === 'Bug: Token-Refresh offline');
      await a.page.getByTestId('details-pane').click({ position: { x: 5, y: 5 } });
      await a.page.keyboard.press('x');
      await eventually('A zeigt den Bug unter Fertig', () => columnHas(a, 'done', 'Bug: Token-Refresh offline'));
      await eventually('A zählt heute 2 von 2', async () => (await a.text('today-progress-value')) === '2 von 2 erledigt');
      await eventually('B zeigt 10 XP für Entwicklung', async () => /\b10 XP/.test(await xpOf(b, 'DEV')));
    });
  },
);
process.exit(passed ? 0 : 1);
