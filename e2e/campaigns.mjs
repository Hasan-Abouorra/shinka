#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 9, Teil 2 (ADR 0037): Kampagnen und Missionen. Gerät A ist ein
 * Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird über die echte App,
 * PowerSync und die API:
 * - Kampagnen stehen oben in Quests; „Neue Kampagne“ braucht Ziel und Bereich.
 * - Missionen in einer Kampagne; eine Quest aus der Mission heraus erfasst gehört zu ihr, eine andere ordnet
 *   B in den Details zu. Fortschritt, Abschließen und Wieder öffnen kommen auf dem anderen Gerät an.
 * - Ohne Netz in einer Mission erfasst, die das andere Gerät löscht: Die Quest bleibt, ohne Mission.
 * - Ohne Netz in einer Kampagne angelegt, die das andere Gerät löscht: Die Mission steht unter „Ohne Kampagne“
 *   und lässt sich verschieben.
 * - Eine gelöschte Kampagne nimmt ihre Missionen mit; die Quests bleiben.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/campaigns.mp4.
 */
import { TIMEOUT, api, eventually, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-kampagnen`;
const DESKTOP = { width: 1280, height: 800 };
const STRENGTH = '100 kg Bankdrücken';
const APP = 'Eigene App veröffentlichen';
const BASICS = 'Grundkraft aufbauen';
const TECHNIQUE = 'Technik';
const STORE = 'Store-Eintrag';
const BENCH = 'Bankdrücken 4x8 mit 80 kg morgen';
const PULLUPS = 'Klimmzüge 3x5 heute';
const RESTS = 'Pausen messen heute';
const CARD = '[data-testid^="campaign-card-"]:not([data-testid$="-line"]):not([data-testid$="-bar"])';
const MISSION_ROW = '[data-testid^="mission-row-"]:not([data-testid$="-line"])';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('tab-quests').click();
  await device.page.getByTestId('campaigns').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).first().textContent({ timeout: 2_000 }).catch(() => null);
}

async function expectText(device, testId, pattern, what, timeout = 8_000) {
  let last = null;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    last = await text(device, testId);
    if (pattern.test(last ?? '')) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${what}: erwartet ${pattern}, gefunden ${JSON.stringify(last)}`);
}

/** Ein sichtbares Element mit dieser Kennung; verdeckte Screens darunter bleiben im Browser stehen. */
function shown(device, testId) {
  return device.page.locator(`[data-testid="${testId}"] >> visible=true`).first();
}

async function visible(device, testId) {
  return (await shown(device, testId).count().catch(() => 0)) > 0;
}

async function type(device, testId, value) {
  device.typed.add(value);
  const input = device.page.getByTestId(testId);
  await input.fill('');
  await input.pressSequentially(value, { delay: 15 });
}

function card(device, title) {
  return device.page.locator(CARD, { hasText: title }).first();
}

/** Zeile und Prozent einer Karte, `null`, wenn sie fehlt. */
async function cardState(device, title) {
  const testId = await card(device, title).getAttribute('data-testid', { timeout: 1_000 }).catch(() => null);
  if (testId === null) {
    return null;
  }
  return {
    line: await text(device, `${testId}-line`),
    percent: await device.page.getByTestId(`${testId}-bar`).getAttribute('aria-valuenow', { timeout: 1_000 }).catch(() => null),
  };
}

async function expectCard(device, title, line, percent) {
  await eventually(`${device.id}: Karte „${title}“ mit „${line}“ und ${percent} %`, async () => {
    const state = await cardState(device, title);
    return state !== null && state.line === line && state.percent === String(percent);
  });
}

function missionRow(device, title) {
  return device.page.locator(MISSION_ROW, { hasText: title }).first();
}

async function openCampaign(device, title) {
  await card(device, title).click({ timeout: TIMEOUT });
  await device.page.getByTestId('campaign-back').waitFor({ timeout: TIMEOUT });
}

async function openMission(device, title) {
  await missionRow(device, title).click({ timeout: TIMEOUT });
  await device.page.getByTestId('mission-title').waitFor({ timeout: TIMEOUT });
}

async function addMission(device, title) {
  await type(device, 'mission-new-input', title);
  await device.page.getByTestId('mission-new-save').click();
  await missionRow(device, title).waitFor({ timeout: TIMEOUT });
}

async function backTo(device, testId) {
  await eventually(`${device.id} kommt zurück`, async () => {
    if (await visible(device, testId)) {
      return true;
    }
    for (const back of ['detail-back', 'mission-back', 'campaign-back']) {
      if (await visible(device, back)) {
        await shown(device, back).click();
        return false;
      }
    }
    return false;
  });
}

function questRow(device, title) {
  return device.page.locator('[data-testid^="quest-row-"]', { hasText: title }).first();
}

async function questId(device, title) {
  const testId = await questRow(device, title).getAttribute('data-testid', { timeout: TIMEOUT });
  return testId.replace('quest-row-', '');
}

async function serverTables(device) {
  return (await api(device, 'GET', '/v1/account/export')).tables;
}

async function serverQuest(device, titleStart) {
  return (await serverTables(device)).quests.find((quest) => quest.title.startsWith(titleStart)) ?? null;
}

const passed = await runScenario(
  {
    name: 'campaigns',
    title: 'Kampagnen und Missionen',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 8,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    await step('Beide melden sich an; über den Quests steht nur „Neue Kampagne“ mit einem Satz, wofür Kampagnen da sind', async () => {
      await signInApp(a);
      await signInApp(b);
      for (const device of [a, b]) {
        await expectText(device, 'campaigns-empty', /^Ein Ziel über Monate, etwa „100 kg Bankdrücken“\./, `${device.id}: Erklärung`);
        if ((await device.page.locator(CARD).count()) !== 0) {
          throw new Error(`${device.id}: Ein neues Konto hat keine Kampagnen`);
        }
      }
    });

    await step(`A legt „${STRENGTH}“ für Fitness an, erst mit Ziel und Bereich; B zeigt die Karte mit „Noch keine Mission“`, async () => {
      await a.page.getByTestId('campaign-new').click();
      await expectText(a, 'campaign-form-submit', /^Schreib zuerst das Ziel$/, 'Ohne Ziel');
      await type(a, 'campaign-form-title', STRENGTH);
      await expectText(a, 'campaign-form-submit', /^Wähl noch den Bereich$/, 'Ohne Bereich');
      await a.page.getByTestId('campaign-form-area-FIT').click();
      await expectText(a, 'campaign-form-submit', /^Kampagne anlegen$/, 'Bereit');
      await a.page.getByTestId('campaign-form-submit').click();
      await a.page.getByTestId('campaign-title').waitFor({ timeout: TIMEOUT });
      if ((await a.page.getByTestId('campaign-title').inputValue()) !== STRENGTH) {
        throw new Error('Die neue Kampagne öffnet sich mit ihrem Titel');
      }
      await expectText(a, 'campaign-area', /^Fitness$/, 'Bereich');
      await expectText(a, 'campaign-progress', /^Noch keine Quests$/, 'Fortschritt ohne Mission');
      await expectCard(b, STRENGTH, 'Noch keine Mission', 0);
      await eventually('Der Server hat die Kampagne', async () =>
        (await serverTables(b)).campaigns.some((row) => row.title === STRENGTH && row.stat === 'FIT'),
      );
    });

    await step(`A legt „${BASICS}“ an und erfasst darin „${BENCH}“, die Mission ist vorgewählt; B zeigt 1 Mission, 1 Quest`, async () => {
      await addMission(a, BASICS);
      await expectText(a, `${await missionRow(a, BASICS).getAttribute('data-testid')}-line`, /^Noch keine Quests$/, 'Zeile der Mission');
      await openMission(a, BASICS);
      await expectText(a, 'mission-campaign', new RegExp(`^${STRENGTH}$`), 'Kampagne der Mission');
      await a.page.getByTestId('mission-add-quest').click();
      await a.page.getByTestId('capture-input').waitFor({ timeout: TIMEOUT });
      const chosen = a.page.getByTestId('capture-mission-option').filter({ hasText: BASICS });
      if ((await chosen.getAttribute('aria-checked', { timeout: TIMEOUT })) !== 'true') {
        throw new Error('Aus der Mission heraus ist sie vorgewählt');
      }
      await type(a, 'capture-input', BENCH);
      await eventually('A erkennt Fitness', async () => (await text(a, 'capture-lens')) === 'Fitness', 5_000);
      await a.page.getByTestId('capture-submit').click();
      await expectText(a, 'capture-created-mission', new RegExp(`^Sie gehört zur Mission „${BASICS}“\\.$`), 'Bestätigung mit Mission');
      await a.page.getByTestId('capture-done').click();
      await a.page.locator('[data-testid^="mission-quest-"]', { hasText: 'Bankdrücken' }).waitFor({ timeout: TIMEOUT });
      await expectText(a, 'mission-progress', /^0 von 1 Quest erledigt$/, 'Fortschritt der Mission');
      await expectCard(b, STRENGTH, '1 Mission, 1 Quest', 0);
      await eventually('Der Server ordnet die Quest der Mission zu', async () => {
        const tables = await serverTables(b);
        const mission = tables.missions.find((row) => row.title === BASICS);
        const quest = tables.quests.find((row) => row.title.startsWith('Bankdrücken'));
        return mission !== undefined && quest?.mission_id === mission.id;
      });
    });

    await step(`A erfasst „${PULLUPS}“ ohne Mission; B ordnet sie in den Details zu und hakt sie ab: 1 von 2 erledigt, 50 %`, async () => {
      await backTo(a, 'capture-open');
      await shown(a, 'capture-open').click();
      await type(a, 'capture-input', PULLUPS);
      await eventually('A erkennt Fitness', async () => (await text(a, 'capture-lens')) === 'Fitness', 5_000);
      if ((await a.page.getByTestId('capture-mission-none').getAttribute('aria-checked', { timeout: TIMEOUT })) !== 'true') {
        throw new Error('Ohne Mission ist „Keine“ gewählt');
      }
      await a.page.getByTestId('capture-submit').click();
      await a.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
      if (await visible(a, 'capture-created-mission')) {
        throw new Error('Ohne Mission nennt die Bestätigung keine');
      }
      await a.page.getByTestId('capture-done').click();

      await eventually('B zeigt „Klimmzüge“', async () => (await questRow(b, 'Klimmzüge').count()) > 0);
      await b.page.getByTestId(`quest-open-${await questId(b, 'Klimmzüge')}`).click();
      await b.page.getByTestId('details-pane').waitFor({ timeout: TIMEOUT });
      if (await visible(b, 'detail-mission-path')) {
        throw new Error('Ohne Mission steht nichts über dem Titel');
      }
      await b.page.getByTestId('detail-mission-option').filter({ hasText: BASICS }).click();
      await expectText(b, 'detail-mission-path', new RegExp(`^${STRENGTH} · Mission ${BASICS}$`), 'Kampagne und Mission über dem Titel');
      await b.page.getByTestId('detail-stage-done').click();
      await expectCard(a, STRENGTH, '1 Mission, 2 Quests', 50);
    });

    await step('A schließt die Mission ab: B zeigt 100 % und „Abgeschlossen“; wieder geöffnet sind es 1 von 2', async () => {
      await openCampaign(a, STRENGTH);
      await openMission(a, BASICS);
      await a.page.getByTestId('mission-complete').click();
      await expectText(a, 'mission-progress', /^Abgeschlossen · 2 von 2 Quests erledigt$/, 'Abgeschlossene Mission');
      await expectCard(b, STRENGTH, '1 Mission, 2 Quests', 100);
      await openCampaign(b, STRENGTH);
      const line = `${await missionRow(b, BASICS).getAttribute('data-testid', { timeout: TIMEOUT })}-line`;
      await expectText(b, line, /^Abgeschlossen · 2 Quests$/, 'Zeile der abgeschlossenen Mission');
      await a.page.getByTestId('mission-reopen').click();
      await expectText(b, 'campaign-progress', /^1 von 2 Quests erledigt$/, 'Wieder offen');
    });

    await step(`Ohne Netz erfasst A „${RESTS}“ in „${TECHNIQUE}“, das B löscht: Die Quest bleibt beim Server, ohne Mission und ohne Ablehnung`, async () => {
      await backTo(a, 'campaign-back');
      await addMission(a, TECHNIQUE);
      await missionRow(b, TECHNIQUE).waitFor({ timeout: TIMEOUT });
      await setOnline(a, false);
      await openMission(a, TECHNIQUE);
      await a.page.getByTestId('mission-add-quest').click();
      await type(a, 'capture-input', RESTS);
      await a.page.getByTestId('capture-submit').click();
      await a.page.getByTestId('capture-done').click({ timeout: TIMEOUT });
      await a.page.locator('[data-testid^="mission-quest-"]', { hasText: 'Pausen messen' }).waitFor({ timeout: TIMEOUT });

      await openMission(b, TECHNIQUE);
      await b.page.getByTestId('mission-delete').click();
      await expectText(b, 'mission-delete-hint', /^Die Mission verschwindet auf allen Geräten\.$/, 'Hinweis ohne Quests');
      await b.page.getByTestId('mission-delete-confirm').click();
      await b.page.getByTestId('campaign-back').waitFor({ timeout: TIMEOUT });
      await eventually('Server ohne die Mission', async () => !(await serverTables(b)).missions.some((row) => row.title === TECHNIQUE));

      await setOnline(a, true);
      await eventually('Der Server hat „Pausen messen“ ohne Mission', async () => {
        const quest = await serverQuest(b, 'Pausen messen');
        return quest !== null && quest.mission_id === null;
      });
      const tables = await serverTables(b);
      const quest = tables.quests.find((row) => row.title.startsWith('Pausen messen'));
      if ((tables.upload_errors ?? []).some((row) => row.row_id === quest.id)) {
        throw new Error('Die Quest landet nicht unter den abgelehnten Uploads');
      }
      await expectText(a, 'mission-missing', /^Diese Mission gibt es nicht mehr\.$/, 'A: Mission gelöscht');
      await backTo(a, 'capture-open');
      await a.page.getByTestId(`quest-open-${await questId(a, 'Pausen messen')}`).click();
      await a.page.getByTestId('detail-mission-none').waitFor({ timeout: TIMEOUT });
      await eventually('A zeigt die Quest ohne Mission', async () =>
        !(await visible(a, 'detail-mission-path')) && (await a.page.getByTestId('detail-mission-none').getAttribute('aria-checked')) === 'true',
      );
    });

    await step(`Ohne Netz legt B in „${APP}“ die Mission „${STORE}“ an, A löscht die Kampagne: „Ohne Kampagne“ auf beiden, B verschiebt sie`, async () => {
      await backTo(a, 'capture-open');
      await a.page.getByTestId('campaign-new').click();
      await type(a, 'campaign-form-title', APP);
      await a.page.getByTestId('campaign-form-area-DEV').click();
      await a.page.getByTestId('campaign-form-submit').click();
      await a.page.getByTestId('campaign-title').waitFor({ timeout: TIMEOUT });
      await backTo(b, 'campaigns');
      await expectCard(b, APP, 'Noch keine Mission', 0);

      await setOnline(b, false);
      await openCampaign(b, APP);
      await addMission(b, STORE);
      await a.page.getByTestId('campaign-delete').click();
      await expectText(a, 'campaign-delete-hint', /^Die Kampagne verschwindet auf allen Geräten\.$/, 'Hinweis ohne Missionen');
      await a.page.getByTestId('campaign-delete-confirm').click();
      await a.page.getByTestId('campaigns').waitFor({ timeout: TIMEOUT });
      await eventually('A ohne die Kampagne', async () => (await card(a, APP).count()) === 0);

      await setOnline(b, true);
      await eventually('Der Server hat die Mission ohne Kampagne', async () =>
        (await serverTables(a)).missions.some((row) => row.title === STORE && row.campaign_id === null),
      );
      await expectText(b, 'campaign-missing', /^Diese Kampagne gibt es nicht mehr\.$/, 'B: Kampagne gelöscht');
      for (const device of [a, b]) {
        await backTo(device, 'campaigns');
        await eventually(`${device.id} zeigt „Ohne Kampagne“`, async () => (await text(device, 'campaign-none-line')) === '1 Mission, 0 Quests');
      }
      await b.page.getByTestId('campaign-none').click();
      await openMission(b, STORE);
      await expectText(b, 'mission-campaign', /^Ohne Kampagne$/, 'Mission ohne Kampagne');
      await b.page.getByTestId('mission-campaign-option').filter({ hasText: STRENGTH }).click();
      await expectText(b, 'mission-campaign', new RegExp(`^${STRENGTH}$`), 'Verschoben');
      await eventually('A ohne „Ohne Kampagne“', async () => !(await visible(a, 'campaign-none')));
      await expectCard(a, STRENGTH, '2 Missionen, 2 Quests', 50);
    });

    await step(`B löscht „${STRENGTH}“ samt Missionen: A zeigt keine Kampagne mehr, die Quests bleiben ohne Mission`, async () => {
      await backTo(b, 'campaigns');
      await openCampaign(b, STRENGTH);
      await b.page.getByTestId('campaign-delete').click();
      await expectText(
        b,
        'campaign-delete-hint',
        /^Die Kampagne und ihre 2 Missionen verschwinden auf allen Geräten\. Die Quests bleiben, nur ohne Mission\.$/,
        'Hinweis mit Missionen',
      );
      await b.page.getByTestId('campaign-delete-confirm').click();
      await b.page.getByTestId('campaigns').waitFor({ timeout: TIMEOUT });
      await eventually('A zeigt keine Kampagne mehr', async () => (await a.page.locator(CARD).count()) === 0 && (await visible(a, 'campaigns-empty')));
      for (const title of ['Bankdrücken', 'Klimmzüge', 'Pausen messen']) {
        if ((await questRow(a, title).count()) === 0) {
          throw new Error(`Die Quest „${title}“ bleibt`);
        }
      }
      await eventually('Der Server hat keine Kampagne und keine Mission, die Quests ohne Mission', async () => {
        const tables = await serverTables(a);
        return tables.campaigns.length === 0 && tables.missions.length === 0 && tables.quests.length === 3 && tables.quests.every((row) => row.mission_id === null);
      });
    });
  },
);

process.exit(passed ? 0 : 1);
