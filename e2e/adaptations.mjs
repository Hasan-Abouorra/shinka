#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 5 (ADR 0033): Anpassungen. Gerät A ist ein Desktop-Browser,
 * Gerät B ein Smartphone, beide mit demselben Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - „Nur vorschlagen“ ist der Standard; ein neues Konto hat ein leeres Anpassungs-Log.
 * - Nach Daten aus vier Wochen schlägt A beim nächsten Start zwei Anpassungen vor, mit Grund und Datenbasis;
 *   B sieht dasselbe Log.
 * - „Warum sehe ich das?“ in den Details einer Quest: Übernehmen macht sie wöchentlich.
 * - Ablehnen ändert nichts; „Automatisch mit Hinweis“ übernimmt eine neue Anpassung sofort, auf beiden Geräten
 *   nur einmal im Log, obwohl beide die Regeln laufen lassen.
 * - Rückgängig nimmt die Wiederholung zurück und lässt einen selbst geänderten Termin.
 * - Anheften, „Alle Anpassungen zurücksetzen“ samt angehefteter und „Wieder aktivieren“.
 * - Bei „Aus“ entsteht nichts Neues; die aktive Anpassung bleibt.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/adaptations.mp4.
 */
import { TIMEOUT, eventually, pause, runScenario } from './harness.mjs';
import { adaptationSeed, pattern, weekly } from './adaptations-seed.mjs';
import { addDays, upload } from './explore-seed.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-adapt`;
const DESKTOP = { width: 1280, height: 800 };
const RECURRING = 'quest.recurring_pattern';
const DAILY_GOAL = 'language.daily_goal';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).first().textContent({ timeout: 2_000 }).catch(() => null);
}

/** Wartet, bis ein Text passt; das Log zeichnet neu, sobald der Abgleich ankommt. */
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

async function checked(device, testId) {
  return (await device.page.getByTestId(testId).getAttribute('aria-checked', { timeout: 2_000 }).catch(() => null)) === 'true';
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

/** Testkennungen der Einträge im Log, in seiner Reihenfolge. */
function logEntries(device) {
  return device.page
    .locator('[data-testid^="adapt-entry-"]')
    .evaluateAll((nodes) => nodes.filter((node) => node.offsetParent !== null).map((node) => node.dataset.testid.replace('adapt-entry-', '')));
}

/** Wartet, bis eine offene Quest in der Liste steht: Dann ist alles davor Hochgeladene auch da. */
async function waitForQuest(device, id) {
  await openTab(device, 'quests');
  await device.page.getByTestId(`quest-open-${id}`).waitFor({ timeout: TIMEOUT });
}

/** Neu laden heißt für die App: neu starten, auf dem Tab, der offen war. Danach laufen die Regeln einmal. */
async function restart(device) {
  await device.page.reload();
  await device.page.getByTestId('tab-profile').waitFor({ timeout: TIMEOUT });
}

async function openQuest(device, id) {
  await openTab(device, 'quests');
  await device.page.getByTestId(`quest-open-${id}`).click({ timeout: TIMEOUT });
  await device.page.getByTestId('detail-due').waitFor({ timeout: TIMEOUT });
}

async function closeQuest(device) {
  await device.page.getByTestId('detail-back').click({ timeout: TIMEOUT });
}

const passed = await runScenario(
  {
    name: 'adaptations',
    title: 'Anpassungen',
    intro: 'Gerät A ist ein Desktop-Browser, Gerät B ein Smartphone, beide mit demselben Konto',
    steps: 8,
    path: '/',
    viewports: { a: DESKTOP },
  },
  async ({ a, b, step }) => {
    let today = '';
    let ids = null;
    let laundry = '';
    const key = (rule, target) => `${rule}-${target}`;

    await step('Beide sehen im Profil „Nur vorschlagen“ als Standard und ein leeres Anpassungs-Log', async () => {
      await signInApp(a);
      await signInApp(b);
      today = await todayOf(a);
      for (const device of [a, b]) {
        await openTab(device, 'profile');
        await expectText(device, 'profile-adapt-empty', /^Noch keine Anpassungen\./, 'Log leer');
        await expectText(device, 'profile-adapt-active', /^0 aktiv$/, 'keine aktiv');
        await eventually(`${device.id} zeigt „Nur vorschlagen“ gewählt`, () => checked(device, 'profile-adapt-mode-suggest'), 5_000);
        if ((await checked(device, 'profile-adapt-mode-hint')) || (await checked(device, 'profile-adapt-mode-off'))) {
          throw new Error(`${device.id}: Mehr als eine Stufe gewählt`);
        }
      }
    });

    await step('Ein drittes Gerät lädt vier Wochen hoch; beim nächsten Start schlägt A zwei Anpassungen mit Grund und Datenbasis vor, B sieht sie auch', async () => {
      const seed = adaptationSeed(today, (await a.session()).deviceId);
      ids = seed.ids;
      await upload(a, seed.operations);
      await waitForQuest(a, ids.mobility);
      await restart(a);
      await openTab(a, 'profile');
      const expected = [key(DAILY_GOAL, ids.languageId), key(RECURRING, ids.mobility)];
      for (const device of [a, b]) {
        let entries = [];
        await eventually(`${device.id} zeigt zwei Vorschläge, der neueste zuerst`, async () => JSON.stringify((entries = await logEntries(device))) === JSON.stringify(expected), TIMEOUT).catch(
          () => {
            throw new Error(`${device.id}: Log ${JSON.stringify(entries)} statt ${JSON.stringify(expected)}`);
          },
        );
        const language = key(DAILY_GOAL, ids.languageId);
        const mobility = key(RECURRING, ids.mobility);
        await expectText(device, `adapt-title-${language}`, exact('Japanisch: 4 statt 6 neue Karten am Tag'), 'Titel Japanisch');
        await expectText(device, `adapt-reason-${language}`, exact('Grund: An 5 der letzten sieben Tage geübt, das Tagesziel aber einmal erreicht.'), 'Grund Japanisch');
        await expectText(
          device,
          `adapt-basis-${language}`,
          exact('Datenbasis: 5 Tage mit Übungen, 1 mit erreichtem Tagesziel in den letzten sieben Tagen.'),
          'Datenbasis Japanisch',
        );
        await expectText(device, `adapt-title-${mobility}`, exact('„Mobility“ jede Woche wiederholen'), 'Titel Mobility');
        await expectText(device, `adapt-reason-${mobility}`, exact('Grund: Du hast „Mobility“ in 3 der letzten vier Wochen neu angelegt.'), 'Grund Mobility');
        await expectText(device, `adapt-basis-${mobility}`, exact('Datenbasis: in 3 von 4 Wochen angelegt, zusammen 3-mal.'), 'Datenbasis Mobility');
        for (const entry of expected) {
          await expectText(device, `adapt-status-${entry}`, /^vorgeschlagen$/, 'Status');
        }
        await expectText(device, 'profile-adapt-active', /^0 aktiv$/, 'keine aktiv');
      }
    });

    await step('B öffnet „Mobility“, liest „Warum sehe ich das?“ und übernimmt: Die Quest wiederholt sich wöchentlich, A zählt eine aktive', async () => {
      const mobility = key(RECURRING, ids.mobility);
      const { label } = weekly(addDays(today, -1));
      await openQuest(b, ids.mobility);
      await expectText(b, `why-${ids.mobility}`, /^Vorschlag der App/, 'Markierung');
      await b.page.getByTestId(`why-toggle-${ids.mobility}`).click();
      await expectText(b, `why-reason-${mobility}`, exact('Grund: Du hast „Mobility“ in 3 der letzten vier Wochen neu angelegt.'), 'Grund in den Details');
      await b.page.getByTestId(`why-apply-${mobility}`).click();
      await expectText(b, 'detail-due', new RegExp(` · ${label}$`), 'Termin mit Wiederholung');
      await expectText(b, `why-${ids.mobility}`, /^Von der App angepasst/, 'Markierung nach dem Übernehmen');
      await expectText(b, `why-status-${mobility}`, /^aktiv$/, 'Status in den Details');
      await closeQuest(b);
      await expectText(a, `adapt-status-${mobility}`, /^aktiv$/, 'Status auf A');
      await expectText(a, 'profile-adapt-active', /^1 aktiv$/, 'eine aktiv auf A');
    });

    await step('A lehnt das Japanisch-Ziel ab: Es bleibt bei 6 neuen Karten am Tag, auch auf B', async () => {
      const language = key(DAILY_GOAL, ids.languageId);
      await a.page.getByTestId(`adapt-decline-${language}`).click();
      await expectText(a, 'profile-toast', /^Abgelehnt\. Die App schlägt das 30 Tage nicht mehr vor\.$/, 'Meldung');
      await expectText(a, `adapt-status-${language}`, /^abgelehnt$/, 'Status abgelehnt');
      if ((await a.page.getByTestId(`adapt-apply-${language}`).count()) !== 0) {
        throw new Error('A: Ein abgelehnter Eintrag bietet noch „Übernehmen“');
      }
      await openQuest(b, ids.daily);
      await expectText(b, 'language-lens', /6 neue am Tag/, 'Japanisch mit 6 Karten');
      if ((await b.page.getByTestId(`why-${ids.languageId}`).count()) !== 0) {
        throw new Error('B: Die Sprach-Lens markiert eine abgelehnte Anpassung');
      }
      await closeQuest(b);
      await openTab(b, 'profile');
      await expectText(b, `adapt-status-${language}`, /^abgelehnt$/, 'Status auf B');
    });

    await step('Mit „Automatisch mit Hinweis“ wird „Wäsche“ aus drei Wochen sofort wöchentlich; beide Geräte rechnen, das Log zeigt sie einmal', async () => {
      const seed = pattern(today, (await a.session()).deviceId, 'Wäsche', [16, 9, 2]);
      laundry = seed.open;
      await upload(a, seed.rows);
      await waitForQuest(a, laundry);
      await waitForQuest(b, laundry);
      await openTab(a, 'profile');
      await openTab(b, 'profile');
      await a.page.getByTestId('profile-adapt-mode-hint').click();
      await expectText(a, 'profile-toast', /^Anpassung durch die App: Automatisch mit Hinweis$/, 'Meldung');
      await eventually('B zeigt „Automatisch mit Hinweis“', () => checked(b, 'profile-adapt-mode-hint'));
      const entry = key(RECURRING, laundry);
      const expected = [entry, key(DAILY_GOAL, ids.languageId), key(RECURRING, ids.mobility)];
      for (const device of [a, b]) {
        let entries = [];
        await eventually(`${device.id} zeigt „Wäsche“ einmal und oben`, async () => JSON.stringify((entries = await logEntries(device))) === JSON.stringify(expected), TIMEOUT).catch(
          () => {
            throw new Error(`${device.id}: Log ${JSON.stringify(entries)} statt ${JSON.stringify(expected)}`);
          },
        );
        await expectText(device, `adapt-status-${entry}`, /^aktiv$/, 'Wäsche aktiv');
        await expectText(device, 'profile-adapt-active', /^2 aktiv$/, 'zwei aktiv');
      }
      // Beide Geräte haben die Regel gerechnet; nach dem Abgleich bleibt es ein Eintrag.
      await pause(3_000);
      for (const device of [a, b]) {
        if (JSON.stringify(await logEntries(device)) !== JSON.stringify(expected)) {
          throw new Error(`${device.id}: Nach dem Abgleich steht „Wäsche“ doppelt im Log`);
        }
      }
      const { label } = weekly(addDays(today, -2));
      await openQuest(b, laundry);
      await expectText(b, 'detail-due', new RegExp(` · ${label}$`), 'Wäsche wöchentlich');
      await b.page.getByTestId(`why-toggle-${laundry}`).click();
      await b.page.getByTestId(`why-undo-${entry}`).waitFor({ timeout: TIMEOUT });
      await closeQuest(b);
    });

    await step('B gibt „Mobility“ selbst einen anderen Termin und nimmt die Anpassung zurück: Die Wiederholung geht, der eigene Termin bleibt', async () => {
      const mobility = key(RECURRING, ids.mobility);
      const repeat = ` · ${weekly(addDays(today, -1)).label}`;
      await openQuest(b, ids.mobility);
      const initial = await text(b, 'detail-due');
      await b.page.getByTestId('detail-due-input').fill(addDays(today, 20));
      await b.page.getByTestId('detail-due-save').click();
      let own = '';
      await eventually('B zeigt den eigenen Termin, weiter wöchentlich', async () => {
        own = (await text(b, 'detail-due')) ?? '';
        return own !== initial && own.endsWith(repeat);
      });
      await b.page.getByTestId(`why-toggle-${ids.mobility}`).click();
      await b.page.getByTestId(`why-undo-${mobility}`).click();
      await expectText(b, `why-message-${ids.mobility}`, /^Zurückgenommen\. Was du selbst geändert hattest, bleibt\.$/, 'Meldung');
      await expectText(b, 'detail-due', exact(own.slice(0, -repeat.length)), 'eigener Termin ohne Wiederholung');
      // Die Markierung hängt an einer eigenen Abfrage der Anpassungen und verschwindet manchmal erst einen Augenblick
      // nach Meldung und Termin; sofort geprüft, scheiterte der Test deshalb gelegentlich (Bestandsaufnahme, Abschnitt 45).
      await eventually(
        'B: Die zurückgenommene Anpassung steht nicht mehr als Markierung',
        async () => (await b.page.getByTestId(`why-toggle-${ids.mobility}`).count()) === 0,
      );
      await closeQuest(b);
      await expectText(a, `adapt-status-${mobility}`, /^zurückgenommen$/, 'Status auf A');
      await expectText(a, `adapt-kept-${mobility}`, /^Was du selbst geändert hattest, ist geblieben\.$/, 'Hinweis auf A');
      await expectText(a, 'profile-adapt-active', /^1 aktiv$/, 'eine aktiv');
    });

    await step('A heftet „Wäsche“ an und setzt alle Anpassungen zurück: auch die angeheftete geht; „Wieder aktivieren“ holt sie zurück', async () => {
      const entry = key(RECURRING, laundry);
      await a.page.getByTestId(`adapt-pin-${entry}`).click();
      await expectText(a, `adapt-status-${entry}`, /^aktiv, angeheftet$/, 'angeheftet');
      await expectText(b, `adapt-status-${entry}`, /^aktiv, angeheftet$/, 'angeheftet auf B');
      await a.page.getByTestId('profile-adapt-reset').click();
      await a.page.getByTestId('profile-adapt-reset-confirm').click();
      await expectText(a, 'profile-toast', /^Eine Anpassung zurückgenommen\.$/, 'Meldung');
      for (const device of [a, b]) {
        await expectText(device, `adapt-status-${entry}`, /^zurückgenommen$/, 'Wäsche zurückgenommen');
        await expectText(device, 'profile-adapt-active', /^0 aktiv$/, 'keine aktiv');
      }
      if ((await a.page.getByTestId('profile-adapt-reset').count()) !== 0) {
        throw new Error('A: „Alle Anpassungen zurücksetzen“ steht ohne aktive Anpassung da');
      }
      await openQuest(b, laundry);
      await expectText(b, 'detail-due', /^(?!.* · )/, 'Wäsche ohne Wiederholung');
      await closeQuest(b);
      await openTab(b, 'profile');
      await a.page.getByTestId(`adapt-reactivate-${entry}`).click();
      await expectText(a, 'profile-toast', /^Wieder aktiv\.$/, 'Meldung');
      await expectText(b, `adapt-status-${entry}`, /^aktiv$/, 'wieder aktiv auf B');
      await expectText(b, 'profile-adapt-active', /^1 aktiv$/, 'eine aktiv auf B');
    });

    await step('B stellt „Aus“ ein: Ein neues Muster bringt beim nächsten Start nichts Neues, die aktive Anpassung bleibt', async () => {
      await b.page.getByTestId('profile-adapt-mode-off').click();
      await eventually('A zeigt „Aus“', () => checked(a, 'profile-adapt-mode-off'));
      const seed = pattern(today, (await a.session()).deviceId, 'Gießen', [17, 10, 3]);
      await upload(a, seed.rows);
      await waitForQuest(a, seed.open);
      await restart(a);
      await openTab(a, 'profile');
      await expectText(a, 'profile-adapt-active', /^1 aktiv$/, 'eine aktiv');
      await pause(3_000);
      const entries = await logEntries(a);
      if (entries.length !== 3 || entries.some((entry) => entry.endsWith(seed.open))) {
        throw new Error(`A: Bei „Aus“ ist etwas Neues entstanden: ${JSON.stringify(entries)}`);
      }
      await openQuest(b, laundry);
      await expectText(b, 'detail-due', / · \p{L}+s$/u, 'Wäsche wiederholt sich weiter');
    });
  },
);

process.exit(passed ? 0 : 1);
