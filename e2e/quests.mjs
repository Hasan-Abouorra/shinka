#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test der Quest-Screens aus Roadmap-Schritt 4, Teil 1 (ADR 0020), mit zwei Geräten
 * und demselben Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - Die Schnellerfassung erkennt den Bereich, plant Sätze und speichert Sprache als „Allgemein“.
 * - Eine Korrektur lernt sie: Dasselbe Wort erkennt sie danach selbst.
 * - Abhaken auf einem Gerät erledigt die Quest oder schiebt die wiederkehrende weiter, und das andere
 *   Gerät zeigt die XP aus dem Ereignis.
 * - Änderungen und Löschen in den Details kommen auf dem anderen Gerät an.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/quests.mp4.
 */
import { TIMEOUT, eventually, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-quests`;

function assertMatch(actual, pattern, what) {
  if (!pattern.test(actual ?? '')) {
    throw new Error(`${what}: erwartet ${pattern}, gefunden ${JSON.stringify(actual)}`);
  }
}

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-overall').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('tab-quests').click();
  await device.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
}

const titles = (device) => device.page.locator('[data-testid^="quest-title-"]').allTextContents();

function row(device, title) {
  return device.page.locator('[data-testid^="quest-row-"]', { hasText: title }).first();
}

async function questId(device, title) {
  const testId = await row(device, title).getAttribute('data-testid', { timeout: TIMEOUT });
  return testId.replace('quest-row-', '');
}

/** Schnellerfassung: tippt den Satz, wartet auf den erkannten Bereich, wählt ihn bei Bedarf selbst. */
async function capture(device, text, { expect, choose } = {}) {
  device.typed.add(text);
  await device.page.getByTestId('capture-open').click();
  await device.page.getByTestId('capture-input').pressSequentially(text, { delay: 30 });
  if (expect !== undefined) {
    await eventually(`${device.id} erkennt ${expect}`, async () => (await device.page.getByTestId('capture-lens').textContent()) === expect, 5_000);
  }
  if (choose !== undefined) {
    await device.page.getByTestId(`capture-type-${choose}`).click();
  }
}

async function submitCapture(device) {
  await device.page.getByTestId('capture-submit').click();
  await device.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-done').click();
  await device.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
}

async function home(device) {
  await device.page.getByTestId('tab-home').click();
  await device.page.getByTestId('home-overall').waitFor({ timeout: TIMEOUT });
}

async function quests(device) {
  await device.page.getByTestId('tab-quests').click();
  await device.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
}

const passed = await runScenario(
  {
    name: 'quests',
    title: 'Quest-Liste und Schnellerfassung',
    intro: 'Zwei Browser mit demselben Konto: Quests erfassen, abhaken, ändern und löschen',
    steps: 8,
    path: '/',
  },
  async ({ a, b, step }) => {
    await step('Beide Geräte melden sich in der App an und öffnen die Quest-Liste', async () => {
      await signInApp(a);
      await signInApp(b);
      await a.page.getByTestId('quests-empty').waitFor({ timeout: TIMEOUT });
    });

    await step('A erfasst „Bankdrücken 4x8 mit 80 kg morgen“: Fitness, vier Sätze, Termin morgen', async () => {
      await capture(a, 'Bankdrücken 4x8 mit 80 kg morgen', { expect: 'Fitness' });
      await submitCapture(a);
      const text = await row(a, 'Bankdrücken').textContent();
      // Seit Schritt 5 eine Übung mit vier geplanten Sätzen; die Zeile zählt die Sätze der Einheit (ADR 0022).
      assertMatch(text, /Fitness · 0 von 4 Sätzen/, 'Zeile von Bankdrücken');
      assertMatch(text, /morgen/, 'Termin von Bankdrücken');
    });

    await step('A erfasst „20 Kanji wiederholen“: Sprache erkannt, gespeichert als allgemeine Quest', async () => {
      await capture(a, '20 Kanji wiederholen', { expect: 'Sprachen' });
      // Seit Schritt 6 nennt der Hinweis die fehlende Sprache und bietet das Formular an (ADR 0024).
      await a.page.getByTestId('capture-language-needed').waitFor({ timeout: TIMEOUT });
      assertMatch(await a.page.getByTestId('capture-language-needed').textContent(), /Noch ist keine Sprache angelegt/, 'Hinweis ohne Sprache');
      await submitCapture(a);
      assertMatch(await row(a, '20 Kanji wiederholen').textContent(), /Allgemein/, 'Zeile der Sprach-Quest');
    });

    await step('A ordnet „Rasen mähen“ den Ritualen zu; danach erkennt die App „Rasen düngen“ selbst', async () => {
      await capture(a, 'Rasen mähen', { expect: 'Allgemein', choose: 'ritual' });
      await submitCapture(a);
      a.typed.add('Rasen düngen');
      await a.page.getByTestId('capture-open').click();
      await a.page.getByTestId('capture-input').pressSequentially('Rasen düngen', { delay: 30 });
      await eventually('A erkennt Rituale aus dem eigenen Vokabular', async () => (await a.page.getByTestId('capture-lens').textContent()) === 'Rituale');
      await a.page.getByTestId('capture-close').click();
      await a.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
    });

    await step('A erfasst „Meditation 10 min täglich“; B zeigt alle vier Quests und kennt das gelernte Wort', async () => {
      await capture(a, 'Meditation 10 min täglich', { expect: 'Rituale' });
      await submitCapture(a);
      assertMatch(await row(a, 'Meditation 10 min').textContent(), /täglich/, 'Zeile der Meditation');
      await eventually('B zeigt die Quests von A', async () => {
        const shown = await titles(b);
        return ['Bankdrücken', '20 Kanji wiederholen', 'Rasen mähen', 'Meditation 10 min'].every((title) => shown.includes(title));
      });
      // Das Vokabular liegt im Profil und kommt über PowerSync auch auf B an.
      await capture(b, 'Rasen düngen', { expect: 'Rituale' });
      await b.page.getByTestId('capture-close').click();
      await b.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
    });

    await step('B hakt Bankdrücken und die Meditation ab; A sieht „Erledigt“, „morgen“ und die XP', async () => {
      await b.page.getByTestId(`quest-check-${await questId(b, 'Bankdrücken')}`).click();
      await b.page.getByTestId(`quest-check-${await questId(b, 'Meditation 10 min')}`).click();
      await eventually('B meldet den nächsten Termin', async () => /Nächster Termin morgen/.test(await b.text('quest-toast')));
      await eventually('A zeigt Bankdrücken unter „Erledigt“', async () =>
        (await a.page.getByTestId('group-done').textContent({ timeout: 1_000 }).catch(() => '')).includes('Bankdrücken'),
      );
      await eventually('A zeigt die Meditation für morgen', async () => /morgen/.test(await row(a, 'Meditation 10 min').textContent()));
      await home(a);
      // Fitness: 10 XP Basis ohne geplante Dauer; Meditation: 10 Minuten ergeben keinen vollen Block.
      await eventually('A zeigt die XP aus den Ereignissen von B', async () =>
        /10 XP/.test(await a.text('home-xp-FIT')) && /10 XP/.test(await a.text('home-xp-GRW')),
      );
      await quests(a);
    });

    await step('A setzt bei „Rasen mähen“ Termin Freitag 18 Uhr und Priorität P1; B zeigt beides', async () => {
      await a.page.getByTestId(`quest-open-${await questId(a, 'Rasen mähen')}`).click();
      await a.page.getByTestId('detail-due-input').pressSequentially('Freitag 18 Uhr', { delay: 30 });
      await a.page.getByTestId('detail-due-save').click();
      await eventually('A zeigt den neuen Termin', async () => /18:00/.test(await a.text('detail-due')));
      await a.page.getByTestId('detail-priority-3').click();
      await a.page.getByTestId('detail-back').click();
      await eventually('B zeigt Termin und Priorität', async () => {
        const text = await row(b, 'Rasen mähen').textContent();
        return /18:00/.test(text) && /P1/.test(text);
      });
    });

    await step('A löscht „20 Kanji wiederholen“; die Quest verschwindet auch bei B', async () => {
      await a.page.getByTestId(`quest-open-${await questId(a, '20 Kanji wiederholen')}`).click();
      await a.page.getByTestId('detail-delete').click();
      await a.page.getByTestId('detail-delete-confirm').click();
      await a.page.getByTestId('capture-open').waitFor({ timeout: TIMEOUT });
      await eventually('B zeigt die Quest nicht mehr', async () => !(await titles(b)).includes('20 Kanji wiederholen'));
    });
  },
);
process.exit(passed ? 0 : 1);
