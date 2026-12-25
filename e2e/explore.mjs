#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 4 (ADR 0032): Explore. Gerät A ist ein Desktop-Browser, Gerät B
 * ein Smartphone, beide mit demselben Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - Explore ist ein Tab zwischen Progress und Profile; ein neues Konto sieht vier leere Abschnitte mit Erklärung.
 * - Daten eines dritten Geräts ergeben Sterne nur für Quests mit Lens; die aktivsten zuerst, Linien nur über
 *   gemeinsame Tags; Bewertungen von Karten zählen für die Sprache.
 * - Ein Stern zeigt aktive Tage, Fokuszeit, gemeinsame Tags und „Als Nächstes“; die Auswahl gilt nur auf dem
 *   Gerät, auf dem getippt wurde.
 * - Lernpfade, Leseliste und Sammlungen stimmen; eine beantwortete Teilfrage ändert den Pfad sofort, auch auf
 *   dem anderen Gerät.
 * - Sammlung und „Öffnen“ führen zu Sprache und Quest.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/explore.mp4.
 */
import { TIMEOUT, eventually, pause, runScenario } from './harness.mjs';
import { addDays, exploreSeed, upload } from './explore-seed.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-explore`;
const DESKTOP = { width: 1280, height: 800 };

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).textContent({ timeout: 2_000 }).catch(() => null);
}

/** Wartet, bis ein Text passt; Explore zeichnet neu, sobald die Abfragen antworten. */
async function expectText(device, testId, pattern, what, timeout = 10_000) {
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

async function openTab(device, tab) {
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

/** „Heute“ des Geräts in seiner Zeitzone, wie die App es rechnet. */
function todayOf(device) {
  return device.page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  });
}

/** Namen der Sterne aus ihren Beschriftungen für Screenreader, in der Reihenfolge der Karte. */
function starLabels(device) {
  return device.page.locator('[data-testid^="explore-star-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
}

function testIds(device, prefix) {
  return device.page.locator(`[data-testid^="${prefix}"]`).evaluateAll((nodes) => nodes.map((node) => node.dataset.testid));
}

const passed = await runScenario(
  {
    name: 'explore',
    title: 'Explore',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 6,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    let today = '';
    let seed = null;

    await step('Beide öffnen Explore zwischen Progress und Profile; ein neues Konto sieht vier leere Abschnitte mit Erklärung', async () => {
      await signInApp(a);
      await signInApp(b);
      today = await todayOf(a);
      const tabs = await Promise.all(['tab-progress', 'tab-explore', 'tab-profile'].map((id) => b.page.getByTestId(id).boundingBox()));
      if (!(tabs[0].x < tabs[1].x && tabs[1].x < tabs[2].x)) {
        throw new Error(`B: Explore steht nicht zwischen Progress und Profile: ${JSON.stringify(tabs.map((tab) => tab.x))}`);
      }
      for (const device of [a, b]) {
        await openTab(device, 'explore');
        await expectText(device, 'explore-map-empty', /^Noch keine Themen\./, 'Karte leer', TIMEOUT);
        await expectText(device, 'explore-paths-empty', /^Noch keine Lernpfade\./, 'Lernpfade leer');
        await expectText(device, 'explore-reading-empty', /^Noch keine Quellen\./, 'Leseliste leer');
        await expectText(device, 'explore-collections-empty', /^Noch keine Sammlungen\./, 'Sammlungen leer');
      }
    });

    await step('Ein drittes Gerät lädt Wissen, Sprache, Dev, Fitness und eine Aufgabe hoch: fünf Sterne, Spanisch am hellsten, Linien über „Verfassung“', async () => {
      seed = exploreSeed(today, (await a.session()).deviceId);
      await upload(a, seed.rows);
      await pause(1_000);
      await upload(a, [...seed.later, ...seed.events]);
      const expected = [
        'Sync-Engine bauen, Development, 2 aktive Tage',
        'Bankdrücken, Fitness, ein aktiver Tag',
        'Spanisch, Languages, 3 aktive Tage',
        'Weimarer Republik verstehen, Knowledge, 2 aktive Tage',
        'Grundgesetz lesen, Knowledge, ein aktiver Tag',
      ];
      let labels = [];
      await eventually('A zeigt fünf Sterne mit ihren aktiven Tagen', async () => JSON.stringify((labels = await starLabels(a))) === JSON.stringify(expected), TIMEOUT).catch(
        () => {
          throw new Error(`Sterne auf A: ${JSON.stringify(labels)}`);
        },
      );
      const size = async (id) => (await a.page.getByTestId(`explore-star-${id}`).locator('div').first().boundingBox()).width;
      if (!((await size(seed.ids.spanish)) > (await size(seed.ids.training)))) {
        throw new Error('A: Spanisch ist nicht größer als Bankdrücken');
      }
      const lines = await a.page.getByTestId('explore-map').locator('line').count();
      if (lines !== 3) {
        throw new Error(`A zeigt ${lines} Linien statt 3`);
      }
      await expectText(a, 'explore-topic-name', exact('Spanisch'), 'Aktivstes Thema gewählt');
      await expectText(a, 'explore-topic-days', exact('An 3 Tagen dran, zuletzt heute.'), 'Tage von Spanisch');
      await expectText(
        a,
        'explore-topic-links',
        exact('Verbunden mit Weimarer Republik verstehen über „Verfassung“; Grundgesetz lesen über „Verfassung“.'),
        'Verbindungen von Spanisch',
      );
      if (await visible(a, 'explore-topic-next')) {
        throw new Error('A: Spanisch zeigt einen nächsten Schritt');
      }
      await expectText(b, 'explore-topic-name', exact('Spanisch'), 'B wählt dasselbe Thema', TIMEOUT);
    });

    await step('A tippt auf Sync-Engine bauen und auf Weimarer Republik: aktive Tage, Fokuszeit, gemeinsame Tags und „Als Nächstes“; B bleibt bei Spanisch', async () => {
      const [, month, date] = addDays(today, -2).split('-');
      await a.page.getByTestId(`explore-star-${seed.ids.sync}`).click();
      await expectText(a, 'explore-topic-name', exact('Sync-Engine bauen'), 'Sync gewählt');
      await expectText(a, 'explore-topic-days', exact(`An 2 Tagen dran, zuletzt am ${date}.${month}. 1 Std. 15 Min. Fokus.`), 'Tage und Fokus');
      await expectText(a, 'explore-topic-next', exact('Als Nächstes: Konflikte pro Feld'), 'Nächster Schritt');
      if (await visible(a, 'explore-topic-links')) {
        throw new Error('A: Sync teilt keinen Tag und hat doch Verbindungen');
      }
      await a.page.getByTestId(`explore-star-${seed.ids.weimar}`).click();
      await expectText(a, 'explore-topic-days', exact('An 2 Tagen dran, zuletzt gestern.'), 'Tage von Weimar');
      await expectText(a, 'explore-topic-next', exact('Als Nächstes: Was regelte Artikel 48?'), 'Nächste Teilfrage');
      await expectText(
        a,
        'explore-topic-links',
        exact('Verbunden mit Spanisch über „Verfassung“; Grundgesetz lesen über „Verfassung“.'),
        'Verbindungen von Weimar',
      );
      const pressedStar = await a.page.getByTestId(`explore-star-${seed.ids.weimar}`).getAttribute('aria-pressed');
      if (pressedStar !== 'true') {
        throw new Error('A: Weimar ist nicht als gewählt markiert');
      }
      await pause(500);
      await expectText(b, 'explore-topic-name', exact('Spanisch'), 'B bleibt bei Spanisch');
    });

    await step('Lernpfade nach letzter Aktivität, die Leseliste mit Stand und eine Sammlung über alle Quests und die Sprache', async () => {
      await expectText(a, `explore-path-next-${seed.ids.weimar}`, exact('1 von 3 · Als Nächstes: Was regelte Artikel 48?'), 'Pfad Weimar');
      await expectText(a, `explore-path-next-${seed.ids.sync}`, exact('1 von 3 · Als Nächstes: Konflikte pro Feld'), 'Pfad Sync');
      const paths = (await testIds(a, 'explore-path-')).filter((id) => !id.startsWith('explore-path-next-') && id !== 'explore-paths');
      if (JSON.stringify(paths) !== JSON.stringify([`explore-path-${seed.ids.weimar}`, `explore-path-${seed.ids.sync}`])) {
        throw new Error(`Reihenfolge der Lernpfade: ${JSON.stringify(paths)}`);
      }
      const states = [
        [seed.sources.reading, 'liest du, 40 %'],
        [seed.sources.started, 'angefangen, 10 %'],
        [seed.sources.unread, 'noch nicht begonnen'],
        [seed.sources.finished, 'gelesen'],
      ];
      for (const [id, state] of states) {
        await expectText(a, `explore-reading-state-${id}`, exact(state), `Stand von ${id}`);
      }
      const order = (await testIds(a, 'explore-reading-')).filter((id) => !id.startsWith('explore-reading-state-') && id !== 'explore-reading');
      if (JSON.stringify(order) !== JSON.stringify(states.map(([id]) => `explore-reading-${id}`))) {
        throw new Error(`Reihenfolge der Leseliste: ${JSON.stringify(order)}`);
      }
      await expectText(a, 'explore-collection-verfassung', /^3 Erkenntnisse und 1 Eintrag zu „Verfassung“/, 'Sammlung Verfassung');
      if ((await testIds(a, 'explore-collection-')).filter((id) => !id.startsWith('explore-collection-item-') && id !== 'explore-collections').length !== 1) {
        throw new Error('A zeigt mehr als eine Sammlung; „Weimar“ hat nur eine Erkenntnis');
      }
      await a.page.getByTestId('explore-collection-verfassung').click();
      await eventually('A klappt die Sammlung auf', async () => (await testIds(a, 'explore-collection-item-')).length === 4, 5_000);
    });

    await step('B öffnet den Lernpfad Weimar und beantwortet „Was regelte Artikel 48?“; A zeigt sofort 2 von 3', async () => {
      await b.page.getByTestId(`explore-path-${seed.ids.weimar}`).click();
      await b.page.getByTestId('knowledge-sub-1').click({ timeout: TIMEOUT });
      await eventually('B hat die Teilfrage beantwortet', async () => (await b.page.getByTestId('knowledge-sub-1').getAttribute('aria-checked')) === 'true', 5_000);
      await expectText(a, `explore-path-next-${seed.ids.weimar}`, exact('2 von 3 · Als Nächstes: Warum scheiterte die Republik?'), 'Pfad auf A', TIMEOUT);
      await expectText(a, 'explore-topic-next', exact('Als Nächstes: Warum scheiterte die Republik?'), 'Stern auf A');
    });

    await step('A öffnet über die Sammlung die Sprache und über „Öffnen“ die Quest', async () => {
      await a.page.getByTestId(`explore-collection-item-${seed.ids.constitution}`).click();
      await eventually('A zeigt die Sprache', async () => a.page.url().includes(`/languages/${seed.ids.languageId}`), TIMEOUT);
      await a.page.goBack();
      await a.page.getByTestId('explore-topic-open').click({ timeout: TIMEOUT });
      await eventually('A zeigt die Quest', async () => a.page.url().includes(`/quest/${seed.ids.weimar}`), TIMEOUT);
    });
  },
);
process.exit(passed ? 0 : 1);
