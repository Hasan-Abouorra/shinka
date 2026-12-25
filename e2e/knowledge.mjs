#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 6, Teil 2 (ADR 0025): die Wissens-Lens. Gerät A ist ein
 * Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird über die echte
 * App, PowerSync und die API:
 * - Die Schnellerfassung erkennt „Buch … lesen 600 Seiten“ als Wissen und legt die Quelle mit an.
 * - Forschungsfrage, Teilfragen (abhaken ohne XP), Quellen mit Seiten oder Prozent und „liest du gerade“,
 *   eine Zeitleiste nach Jahr; ungültige Angaben lehnt die Lens mit einer Meldung ab.
 * - Auf dem Smartphone sind Erkenntnisse, Quellen und Zeitleiste Tabs, auf dem Desktop Spalten.
 * - Ohne Netz halten beide Geräte je eine Erkenntnis fest; beide bleiben, je 15 XP Knowledge.
 * - Verknüpfungen mit Teilfragen, der Zeitleiste und anderen Erkenntnissen, auf beiden Seiten sichtbar.
 * - Eine Quelle mit Erkenntnissen bleibt; eine entfernte Teilfrage nimmt ihre Verknüpfungen mit, auch
 *   beim Server; eine gelöschte Erkenntnis lässt ihre XP stehen.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/knowledge.mp4.
 */
import { TIMEOUT, api, eventually, pause, runScenario, showXpInMessages } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-knw`;
const DESKTOP = { width: 1280, height: 800 };
const TASK = 'Buch Weimar 1918–1933 lesen 600 Seiten';
const QUESTION = 'Warum scheiterte Weimar, und was lernte das Grundgesetz daraus?';
const SUB_ONE = 'Welche Rolle spielte Artikel 48?';
const SUB_TWO = 'Warum gilt das konstruktive Misstrauensvotum als Lehre?';
const INSIGHT_A = 'Artikel 48 erlaubte dem Reichspräsidenten Notverordnungen.';
const INSIGHT_B = 'These: Das konstruktive Misstrauensvotum antwortet auf Artikel 48.';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('tab-quests').click();
}

/** Regulärer Ausdruck für genau diesen Text; Fragezeichen und Punkte gelten wörtlich. */
function exact(value, prefix = '') {
  return new RegExp(`^${prefix}${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

function row(device, title) {
  return device.page.locator('[data-testid^="quest-row-"]', { hasText: title }).first();
}

async function questId(device, title) {
  const testId = await row(device, title).getAttribute('data-testid', { timeout: TIMEOUT });
  return testId.replace('quest-row-', '');
}

async function text(device, testId) {
  return device.page.getByTestId(testId).textContent({ timeout: 2_000 }).catch(() => null);
}

/** Wartet, bis ein Text passt; die Lens zeichnet nach dem Schreiben neu, sobald die Abfrage antwortet. */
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
  throw new Error(`${what}: erwartet ${pattern}, gefunden ${JSON.stringify(last)}`);
}

async function visible(device, testId) {
  return device.page.getByTestId(testId).isVisible().catch(() => false);
}

async function checked(device, testId) {
  return (await device.page.getByTestId(testId).getAttribute('aria-checked', { timeout: 2_000 }).catch(() => null)) === 'true';
}

async function fill(device, testId, value) {
  const input = device.page.getByTestId(testId);
  await input.fill('');
  // Inhalte dürfen in keinem Protokoll stehen; einzelne Zahlen stehen dort ohnehin überall.
  if (!/^\d+$/.test(value)) {
    device.typed.add(value);
  }
  await input.pressSequentially(value, { delay: 10 });
}

async function capture(device, input) {
  device.typed.add(input);
  await device.page.getByTestId('capture-open').click({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-input').pressSequentially(input, { delay: 20 });
  await eventually(`${device.id} erkennt Wissen`, async () => (await text(device, 'capture-lens')) === 'Wissen', 5_000);
  await expectText(device, 'capture-detection', /Quelle Buch „Weimar 1918–1933“, 600 Seiten/, 'Quelle in der Vorschau');
  await device.page.getByTestId('capture-submit').click();
  await device.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-done').click();
}

async function open(device, title) {
  await device.page.getByTestId(`quest-open-${await questId(device, title)}`).click();
  await device.page.getByTestId('knowledge-lens').waitFor({ timeout: TIMEOUT });
}

/** Karten der Erkenntnisse als Nummer und Text, in der Reihenfolge auf dem Bildschirm. */
async function insightCardsOf(device) {
  const all = await device.page
    .locator('[data-testid^="knowledge-insight-"]')
    .evaluateAll((elements) => elements.map((element) => [element.getAttribute('data-testid') ?? '', element.textContent ?? '']));
  return all.flatMap(([testId, content]) => {
    const match = /^knowledge-insight-(\d+)$/.exec(testId);
    return match === null ? [] : [{ index: Number(match[1]), content }];
  });
}

/** Nummer der Karte einer Erkenntnis; die neueste steht oben. `-1`, wenn es sie nicht gibt. */
async function insightIndex(device, body) {
  return (await insightCardsOf(device)).find((card) => card.content.includes(body))?.index ?? -1;
}

async function insightCards(device) {
  return (await insightCardsOf(device)).length;
}

async function xp(device, stat) {
  await device.page.getByTestId('tab-home').click();
  const value = await text(device, `home-xp-${stat}`);
  await device.page.getByTestId('tab-quests').click();
  return value;
}

async function serverTables(device) {
  return (await api(device, 'GET', '/v1/account/export')).tables;
}

const passed = await runScenario(
  {
    name: 'knowledge',
    title: 'Wissens-Lens',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 10,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    await step('Beide melden sich an; A erfasst „Buch Weimar 1918–1933 lesen 600 Seiten“ als Wissen samt Quelle; auf dem Smartphone sind die Bereiche Tabs', async () => {
      await signInApp(a);
      await signInApp(b);
      // Bei „Dezent“ nennen Meldungen XP nur mit diesem Schalter (ADR 0036); dieser Test prüft „+15 XP Knowledge“ auf
      // beiden Geräten, auch ohne Netz. Der Schalter gilt für das Konto: A schaltet ihn ein, B wartet, bis er ankommt.
      await showXpInMessages(a);
      await showXpInMessages(b, { click: false });
      await capture(a, TASK);
      await open(a, TASK);
      await expectText(a, 'knowledge-question', exact(TASK), 'Forschungsfrage aus dem Titel');
      await expectText(a, 'knowledge-progress', /^Noch keine Teilfragen · 0 % gelesen$/, 'Leere Recherche');
      if (!(await visible(a, 'knowledge-tab-insights')) || !(await visible(a, 'knowledge-tab-timeline'))) {
        throw new Error('Auf dem Smartphone sind Erkenntnisse, Quellen und Zeitleiste Tabs');
      }
      await a.page.getByTestId('knowledge-tab-sources').click();
      await expectText(a, 'knowledge-source-0-title', /^Weimar 1918–1933$/, 'Quelle aus der Schnellerfassung');
      await expectText(a, 'knowledge-source-0-progress', /^0 von 600 Seiten · 0 %$/, 'Fortschritt in Seiten');
    });

    await step('A stellt die Forschungsfrage und zwei Teilfragen; die erste ist beantwortet, ohne XP', async () => {
      await a.page.getByTestId('knowledge-question-edit').click();
      await fill(a, 'knowledge-question-input', QUESTION);
      await a.page.getByTestId('knowledge-question-save').click();
      await expectText(a, 'knowledge-question', exact(QUESTION), 'Neue Forschungsfrage');
      for (const [index, subquestion] of [SUB_ONE, SUB_TWO].entries()) {
        await fill(a, 'knowledge-sub-input', subquestion);
        await a.page.getByTestId('knowledge-sub-add').click();
        await expectText(a, 'knowledge-progress', new RegExp(`^0 von ${index + 1} beantwortet`), `${index + 1} Teilfragen`);
      }
      await a.page.getByTestId('knowledge-sub-0').click();
      await expectText(a, 'knowledge-progress', /^1 von 2 beantwortet · 0 % gelesen$/, 'Beantwortete Teilfrage');
      if (!(await checked(a, 'knowledge-sub-0')) || (await checked(a, 'knowledge-sub-1'))) {
        throw new Error('Nur die erste Teilfrage ist beantwortet');
      }
      await pause(300);
      if (await visible(a, 'knowledge-message')) {
        throw new Error('Teilfragen bringen keine XP, also keine Meldung');
      }
    });

    await step('A liest im Buch weiter und legt eine Primärquelle mit 40 % an; „liest du gerade“ folgt der letzten Änderung; 700 Seiten lehnt die Lens ab', async () => {
      await a.page.getByTestId('knowledge-source-0-more').click();
      await expectText(a, 'knowledge-source-0-progress', /^10 von 600 Seiten · 2 %$/, 'Zehn Seiten weiter');
      await a.page.getByTestId('knowledge-source-0-now').waitFor({ timeout: 5_000 });
      await a.page.getByTestId('knowledge-source-new-type-primary').click();
      await fill(a, 'knowledge-source-new-title', 'Verfassung des Deutschen Reichs');
      await fill(a, 'knowledge-source-new-author', '1919');
      await fill(a, 'knowledge-source-new-progress', '40');
      await a.page.getByTestId('knowledge-source-new-save').click();
      await expectText(a, 'knowledge-message', /^Quelle hinzugefügt: Verfassung des Deutschen Reichs$/, 'Neue Quelle');
      await expectText(a, 'knowledge-source-1-progress', /^40 % gelesen$/, 'Fortschritt in Prozent');
      await a.page.getByTestId('knowledge-source-1-now').waitFor({ timeout: 5_000 });
      if (await visible(a, 'knowledge-source-0-now')) {
        throw new Error('„liest du gerade“ steht an genau einer Quelle');
      }
      await a.page.getByTestId('knowledge-source-0-more').click();
      await expectText(a, 'knowledge-source-0-progress', /^20 von 600 Seiten · 3 %$/, 'Weitere zehn Seiten');
      await a.page.getByTestId('knowledge-source-0-now').waitFor({ timeout: 5_000 });
      await a.page.getByTestId('knowledge-source-0-edit').click();
      await fill(a, 'knowledge-source-edit-progress', '700');
      await a.page.getByTestId('knowledge-source-edit-save').click();
      await expectText(a, 'knowledge-source-edit-error', /^Gelesen: eine ganze Zahl von 0 bis 600 Seiten\.$/, 'Zu viele Seiten');
      await a.page.getByTestId('knowledge-source-edit-cancel').click();
      await expectText(a, 'knowledge-source-0-progress', /^20 von 600 Seiten · 3 %$/, 'Fortschritt bleibt');
      await expectText(a, 'knowledge-progress', /^1 von 2 beantwortet · 22 % gelesen$/, 'Mittel über beide Quellen');
    });

    await step('A legt die Zeitleiste an: 1933 vor 1919 eingegeben, angezeigt nach Jahr; „neunzehnhundert“ ist kein Jahr', async () => {
      await a.page.getByTestId('knowledge-tab-timeline').click();
      await fill(a, 'knowledge-time-new-year', 'neunzehnhundert');
      await fill(a, 'knowledge-time-new-text', 'Ein Jahr in Worten');
      await a.page.getByTestId('knowledge-time-new-save').click();
      await expectText(a, 'knowledge-time-new-error', /^Jahr: etwa 1919 oder 44 v\. Chr\.$/, 'Jahr in Worten');
      await fill(a, 'knowledge-time-new-year', '1933');
      await fill(a, 'knowledge-time-new-text', 'Hitler wird Reichskanzler.');
      await a.page.getByTestId('knowledge-time-new-save').click();
      await expectText(a, 'knowledge-time-0-when', /^1933$/, 'Erster Eintrag');
      await fill(a, 'knowledge-time-new-year', '1919');
      await fill(a, 'knowledge-time-new-date', '14. August 1919');
      await fill(a, 'knowledge-time-new-text', 'Die Weimarer Reichsverfassung tritt in Kraft.');
      await a.page.getByTestId('knowledge-time-new-save').click();
      await expectText(a, 'knowledge-time-0-when', /^14\. August 1919$/, '1919 steht vor 1933');
      await expectText(a, 'knowledge-time-1-when', /^1933$/, '1933 danach');
      await expectText(a, 'knowledge-tab-timeline', /^Zeitleiste 2$/, 'Zwei Einträge');
    });

    await step('B öffnet die Recherche auf dem Desktop: Erkenntnisse links, Quellen und Zeitleiste rechts, ohne Tabs; die Liste zeigt Teilfragen und Lesefortschritt', async () => {
      await eventually('B zeigt die Zeile der Recherche', async () => /Wissen · 1 von 2 Teilfragen · 22 % gelesen/.test((await row(b, TASK).textContent({ timeout: 2_000 }).catch(() => '')) ?? ''));
      await open(b, TASK);
      await expectText(b, 'knowledge-question', exact(QUESTION), 'Forschungsfrage auf B');
      // Die Lens kennt ihre Breite erst nach dem ersten Messen; bis dahin zeigt sie Tabs.
      await eventually(
        'Auf dem Desktop stehen die Bereiche in Spalten, nicht in Tabs',
        async () => !(await visible(b, 'knowledge-tab-insights')) && (await visible(b, 'knowledge-sources')),
        5_000,
      );
      for (const box of ['knowledge-insights', 'knowledge-sources', 'knowledge-timeline']) {
        if (!(await visible(b, box))) {
          throw new Error(`Auf dem Desktop ist ${box} zugleich zu sehen`);
        }
      }
      const insights = await b.page.getByTestId('knowledge-insights').boundingBox();
      const sources = await b.page.getByTestId('knowledge-sources').boundingBox();
      if (insights === null || sources === null || !(insights.x < sources.x)) {
        throw new Error('Erkenntnisse stehen links von den Quellen');
      }
    });

    await step('Ohne Netz halten beide eine Erkenntnis fest: A aus dem Buch mit Stelle, Tags, Teilfrage und Zeitleiste, B als eigene These; je +15 XP', async () => {
      await setOnline(a, false);
      await setOnline(b, false);
      await a.page.getByTestId('knowledge-tab-insights').click();
      await a.page.getByTestId('knowledge-insight-save').click();
      await expectText(a, 'knowledge-insight-error', /^Schreib die Erkenntnis in ein paar Worten auf\.$/, 'Leere Erkenntnis');
      if (!(await checked(a, 'knowledge-insight-source-0'))) {
        throw new Error('Vorgeschlagen ist die Quelle, die A gerade liest');
      }
      await fill(a, 'knowledge-insight-body', INSIGHT_A);
      await fill(a, 'knowledge-insight-place', 'S. 112');
      await fill(a, 'knowledge-insight-tags', 'Verfassung, Exekutive');
      await a.page.getByTestId('knowledge-insight-sub-0').click();
      await a.page.getByTestId('knowledge-insight-time-0').click();
      await a.page.getByTestId('knowledge-insight-save').click();
      await expectText(a, 'knowledge-message', /^\+15 XP Knowledge$/, 'XP auf A');
      await expectText(a, 'knowledge-insight-0-source', /^Weimar 1918–1933 · S\. 112$/, 'Quelle und Stelle');
      await expectText(a, 'knowledge-insight-0-tags', /^VerfassungExekutive$/, 'Tags');
      await expectText(a, 'knowledge-insight-0-supports', exact(SUB_ONE, 'Stützt: '), 'Gestützte Teilfrage');
      await expectText(a, 'knowledge-insight-0-timeline', /^Zeitleiste: 14\. August 1919: Die Weimarer Reichsverfassung tritt in Kraft\.$/, 'Eintrag der Zeitleiste');
      await expectText(a, 'knowledge-sub-0-support', /^1 Erkenntnis stützt sie$/, 'Stütze der Teilfrage');

      await fill(b, 'knowledge-insight-body', INSIGHT_B);
      await b.page.getByTestId('knowledge-insight-source-none').click();
      await b.page.getByTestId('knowledge-insight-sub-0').click();
      await b.page.getByTestId('knowledge-insight-sub-1').click();
      await b.page.getByTestId('knowledge-insight-save').click();
      await expectText(b, 'knowledge-message', /^\+15 XP Knowledge$/, 'XP auf B');
      await expectText(b, 'knowledge-insight-0-source', /^Eigene These$/, 'Eigene These');
      if (await visible(b, 'knowledge-insight-place')) {
        throw new Error('Eine eigene These hat keine Stelle');
      }
    });

    await step('Wieder mit Netz: Beide Erkenntnisse auf beiden Geräten und beim Server; Teilfrage 1 stützen zwei; 30 XP Knowledge', async () => {
      await setOnline(a, true);
      await setOnline(b, true);
      await expectText(a, 'knowledge-tab-insights', /^Erkenntnisse 2$/, 'Zwei Erkenntnisse auf A', TIMEOUT);
      await eventually('B zeigt zwei Erkenntnisse', async () => (await insightCards(b)) === 2);
      await expectText(a, 'knowledge-sub-0-support', /^2 Erkenntnisse stützen sie$/, 'Teilfrage 1 auf A');
      await expectText(a, 'knowledge-sub-1-support', /^1 Erkenntnis stützt sie$/, 'Teilfrage 2 auf A');
      await expectText(b, 'knowledge-sub-0-support', /^2 Erkenntnisse stützen sie$/, 'Teilfrage 1 auf B', TIMEOUT);
      await eventually('Der Server hat beide Erkenntnisse, ihre Verknüpfungen und zwei Ereignisse', async () => {
        const tables = await serverTables(a);
        const notes = tables.notes.filter((note) => note.body === INSIGHT_A || note.body === INSIGHT_B);
        const tagged = notes.find((note) => note.body === INSIGHT_A);
        const events = tables.events.filter((event) => event.type === 'knowledge.insight_captured');
        return notes.length === 2 && JSON.stringify(tagged?.tags) === '["Verfassung","Exekutive"]' && tables.note_links.length === 4 && events.length === 2;
      });
      await eventually('B zeigt 30 XP Knowledge', async () => /· 30 XP$/.test((await xp(b, 'KNW')) ?? ''));
      await open(b, TASK);
    });

    await step('B verknüpft die These mit der Erkenntnis von A; beide Karten zeigen die Verknüpfung, auch auf A', async () => {
      const these = await insightIndex(b, INSIGHT_B);
      await b.page.getByTestId(`knowledge-insight-${these}-edit`).click();
      await b.page.getByTestId('knowledge-edit-note-0').click();
      await b.page.getByTestId('knowledge-edit-save').click();
      await expectText(b, 'knowledge-message', /^Erkenntnis geändert\.$/, 'Geändert');
      await expectText(b, `knowledge-insight-${await insightIndex(b, INSIGHT_B)}-links`, /^1 Verknüpfung$/, 'Verknüpfung an der These');
      await expectText(b, `knowledge-insight-${await insightIndex(b, INSIGHT_A)}-links`, /^1 Verknüpfung$/, 'Verknüpfung an der anderen Seite');
      await eventually('A zeigt die Verknüpfung an seiner Erkenntnis', async () => (await text(a, `knowledge-insight-${await insightIndex(a, INSIGHT_A)}-links`)) === '1 Verknüpfung');
      const mine = await insightIndex(a, INSIGHT_A);
      await a.page.getByTestId(`knowledge-insight-${mine}-links`).click();
      await expectText(a, `knowledge-insight-${mine}-linked`, /^↔ These: Das konstruktive Misstrauensvotum antwortet auf Artikel 48\.$/, 'Verknüpfte These');
    });

    await step('Eine Quelle mit Erkenntnis bleibt; die entfernte Teilfrage 1 nimmt ihre Verknüpfungen mit, auch beim Server', async () => {
      await a.page.getByTestId('knowledge-tab-sources').click();
      await a.page.getByTestId('knowledge-source-0-remove').click();
      await expectText(a, 'knowledge-message', /^„Weimar 1918–1933“ bleibt: Eine Erkenntnis stammt aus dieser Quelle\.$/, 'Quelle bleibt');
      await expectText(a, 'knowledge-tab-sources', /^Quellen 2$/, 'Beide Quellen da');
      await a.page.getByTestId('knowledge-sub-0-remove').click();
      await expectText(a, 'knowledge-message', exact(SUB_ONE, 'Teilfrage entfernt: '), 'Teilfrage entfernt');
      await expectText(a, 'knowledge-progress', /^0 von 1 beantwortet · 22 % gelesen$/, 'Eine offene Teilfrage');
      await a.page.getByTestId('knowledge-tab-insights').click();
      if (await visible(a, `knowledge-insight-${await insightIndex(a, INSIGHT_A)}-supports`)) {
        throw new Error('Die Erkenntnis von A stützt keine Teilfrage mehr');
      }
      await eventually('B zeigt nur noch die zweite Teilfrage an der These', async () =>
        (await text(b, `knowledge-insight-${await insightIndex(b, INSIGHT_B)}-supports`)) === `Stützt: ${SUB_TWO}`);
      await eventually('Beim Server sind die Verknüpfungen zur Teilfrage weg, mit Löschvermerk', async () => {
        const tables = await serverTables(a);
        const tombstones = tables.tombstones.filter((tombstone) => tombstone.table_name === 'note_links');
        return tables.note_links.length === 3 && tombstones.length === 2;
      });
    });

    await step('A löscht die These: Die Verknüpfung verschwindet auf beiden Geräten, die XP bleiben bei 30', async () => {
      const these = await insightIndex(a, INSIGHT_B);
      await a.page.getByTestId(`knowledge-insight-${these}-remove`).click();
      await a.page.getByTestId(`knowledge-insight-${these}-confirm`).click();
      await expectText(a, 'knowledge-message', /^Erkenntnis gelöscht; ihre XP bleiben\.$/, 'Gelöscht');
      await expectText(a, 'knowledge-tab-insights', /^Erkenntnisse 1$/, 'Eine Erkenntnis');
      if (await visible(a, `knowledge-insight-${await insightIndex(a, INSIGHT_A)}-links`)) {
        throw new Error('Ohne die These hat die Erkenntnis von A keine Verknüpfung mehr');
      }
      await eventually('B zeigt eine Erkenntnis', async () => (await insightCards(b)) === 1);
      await eventually('Beim Server: eine Erkenntnis, eine Verknüpfung, zwei Ereignisse', async () => {
        const tables = await serverTables(a);
        const events = tables.events.filter((event) => event.type === 'knowledge.insight_captured');
        return tables.notes.length === 1 && tables.note_links.length === 1 && events.length === 2;
      });
      await eventually('B zeigt weiter 30 XP Knowledge', async () => /· 30 XP$/.test((await xp(b, 'KNW')) ?? ''));
      await eventually('B zeigt die Zeile der Recherche', async () => /Wissen · 0 von 1 Teilfrage · 22 % gelesen/.test((await row(b, TASK).textContent({ timeout: 2_000 }).catch(() => '')) ?? ''));
    });
  },
);

process.exit(passed ? 0 : 1);
