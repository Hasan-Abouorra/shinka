#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 9, Teil 4 (ADR 0039): Wochen-Arcs. Gerät A ist ein Smartphone, Gerät B ein
 * Desktop-Browser, beide mit demselben Testkonto; ein drittes Gerät lädt zwei Kampagnen aus der Vorwoche hoch. Geprüft
 * wird über die echte App, PowerSync und die API:
 * - Bei „Dezent“ gibt es keinen Arc, bei „Voll“ zeigen beide Geräte denselben in Explore.
 * - Ein Satz der Übung des Ziels bewegt den Arc einer Fitness-Kampagne, auch im Screen der Kampagne.
 * - Ist die Kampagne an der Reihe abgeschlossen, kommt der Arc aus der nächsten aktiven; abgehakte Quests ihrer Mission
 *   zählen bis „Geschafft“.
 * - Eine Kampagne dieser Woche ändert den Arc nicht; zurück bei „Dezent“ ist er weg.
 * Die abgeschlossene Kampagne vor der aktiven macht den Arc unabhängig von der Nummer der Woche: Reihum ist immer nur
 * eine Kampagne aktiv. Dass die Kampagnen aus der Vorwoche stammen, steht in ihren UUIDv7. Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/arcs.mp4.
 */
import { addDays, upload, uuidV7 } from './explore-seed.mjs';
import { TIMEOUT, eventually, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-arcs`;
const DESKTOP = { width: 1280, height: 800 };
const BENCH = '100 kg Bankdrücken';
const SITE = 'Website-Relaunch';
const QUESTS = ['Hero bauen', 'Navigation bauen', 'Footer bauen'];
const TRAINING = 'Bankdrücken 3x5 mit 80 kg heute';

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

async function openTab(device, tab) {
  await backTo(device);
  await device.page.getByTestId(`tab-${tab}`).click({ timeout: TIMEOUT });
}

/** Schließt Details, Mission und Kampagne, bis die Tabs wieder vorn sind. */
async function backTo(device) {
  await eventually(`${device.id} kommt zurück zu den Tabs`, async () => {
    for (const back of ['detail-back', 'mission-back', 'campaign-back']) {
      if (await visible(device, back)) {
        await shown(device, back).click();
        return false;
      }
    }
    return true;
  });
}

function todayOf(device) {
  return device.page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  });
}

/** „Noch 4 Tage“ oder am Sonntag „Heute ist der letzte Tag“, wie die App bis Sonntag zählt (ADR 0039, Punkt 4). */
function timeLineOf(today) {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const left = 7 - weekday;
  return left === 1 ? 'Heute ist der letzte Tag' : `Noch ${left} Tage`;
}

async function expectArc(device, campaign, task, progress, time) {
  await openTab(device, 'explore');
  await expectText(device, 'explore-arc-campaign', new RegExp(`^Kampagne: ${campaign}$`), 'Kampagne des Arcs');
  await expectText(device, 'explore-arc-task', new RegExp(`^${task}$`), 'Aufgabe des Arcs');
  await expectText(device, 'explore-arc-progress', new RegExp(`^${progress}$`), 'Stand des Arcs');
  await expectText(device, 'explore-arc-time', time, 'Tage des Arcs');
}

async function expectNoArc(device) {
  await openTab(device, 'explore');
  await device.page.getByTestId('explore').waitFor({ timeout: TIMEOUT });
  await eventually(`${device.id} ohne Arc`, async () => (await device.page.getByTestId('explore-arc').count()) === 0, 8_000);
}

async function setIntensity(device, intensity) {
  await openTab(device, 'profile');
  await shown(device, `profile-intensity-${intensity}`).click();
}

function card(device, title) {
  return device.page.locator('[data-testid^="campaign-card-"]:not([data-testid$="-line"]):not([data-testid$="-bar"])', { hasText: title }).first();
}

async function openCampaign(device, title) {
  await openTab(device, 'quests');
  await card(device, title).click({ timeout: TIMEOUT });
  await device.page.getByTestId('campaign-back').waitFor({ timeout: TIMEOUT });
}

async function questId(device, title) {
  const row = device.page.locator('[data-testid^="quest-row-"]', { hasText: title }).first();
  return (await row.getAttribute('data-testid', { timeout: TIMEOUT })).replace('quest-row-', '');
}

/** Zwei Kampagnen aus der Vorwoche: zuerst die abgeschlossene „Website-Relaunch“ mit Mission und drei Quests, dann die aktive Fitness-Kampagne. */
function arcSeed(today, deviceId) {
  let counter = 0;
  const now = Date.now();
  const lww = (table, data, id = uuidV7(now + counter + 1)) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id, data: { ...data, field_versions: { '*': stamp } } };
  };
  // Die Zeit des Anlegens steckt in der UUIDv7 (ADR 0039, Punkt 2): Diese IDs stammen aus der Vorwoche.
  const daysAgo = (days) => uuidV7(Date.parse(`${addDays(today, -days)}T09:00:00.000Z`));
  const site = lww('campaigns', { title: SITE, stat: 'DEV', status: 'done' }, daysAgo(10));
  const bench = lww('campaigns', { title: BENCH, stat: 'FIT', goal: { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 } }, daysAgo(9));
  const mission = lww('missions', { campaign_id: site.id, title: 'Startseite', status: 'active' });
  const quests = QUESTS.map((title) =>
    lww('quests', { title, lens: 'general', status: 'open', priority: 0, tags: [], payload: { v: 1 }, payload_version: 1, mission_id: mission.id, due_on: today }),
  );
  return [site, bench, mission, ...quests];
}

const passed = await runScenario(
  {
    name: 'arcs',
    title: 'Wochen-Arcs',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 6,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    let today = '';

    await step(`Ein drittes Gerät lädt „${SITE}“ (abgeschlossen) und „${BENCH}“ aus der Vorwoche hoch; bei „Dezent“ zeigt Explore keinen Arc`, async () => {
      await signInApp(a);
      await signInApp(b);
      today = await todayOf(a);
      await upload(a, arcSeed(today, (await a.session()).deviceId));
      for (const device of [a, b]) {
        await openTab(device, 'quests');
        await card(device, BENCH).waitFor({ timeout: TIMEOUT });
        await expectNoArc(device);
      }
    });

    await step(`A stellt „Voll“ ein: Beide Geräte zeigen denselben Arc „An 2 Tagen Bankdrücken trainieren“ aus „${BENCH}“`, async () => {
      await setIntensity(a, 'full');
      for (const device of [a, b]) {
        await expectArc(device, BENCH, 'An 2 Tagen Bankdrücken trainieren', '0 von 2 Tagen', new RegExp(`^${timeLineOf(today)}$`));
      }
    });

    await step(`A erfasst „${TRAINING}“ und schließt einen Satz ab: B zeigt „1 von 2 Tagen“, der Screen der Kampagne auf A ebenso`, async () => {
      await openTab(a, 'quests');
      a.typed.add(TRAINING);
      await shown(a, 'capture-open').click();
      await shown(a, 'capture-input').pressSequentially(TRAINING, { delay: 15 });
      await eventually('A erkennt Fitness', async () => (await text(a, 'capture-lens')) === 'Fitness', 5_000);
      await shown(a, 'capture-submit').click();
      await shown(a, 'capture-done').click({ timeout: TIMEOUT });
      await shown(a, `quest-open-${await questId(a, 'Bankdrücken')}`).click();
      await a.page.getByTestId('fitness-lens').waitFor({ timeout: TIMEOUT });
      await shown(a, 'fitness-log').click();
      await expectArc(b, BENCH, 'An 2 Tagen Bankdrücken trainieren', '1 von 2 Tagen', new RegExp(`^${timeLineOf(today)}$`));
      if ((await b.page.getByTestId('explore-arc-bar').getAttribute('aria-valuenow')) !== '50') {
        throw new Error('B: Der Balken des Arcs steht bei 50 %');
      }
      await openCampaign(a, BENCH);
      await expectText(a, 'campaign-arc', /^Arc der Woche: An 2 Tagen Bankdrücken trainieren, 1 von 2 Tagen$/, 'Arc im Screen');
    });

    await step(`B schließt „${BENCH}“ ab: kein Arc mehr; B öffnet „${SITE}“ wieder: Arc „3 Quests …“ auf beiden Geräten`, async () => {
      await openCampaign(b, BENCH);
      await shown(b, 'campaign-complete').click();
      await expectText(b, 'campaign-done', /^Abgeschlossen\./, 'abgeschlossen');
      for (const device of [b, a]) {
        await openTab(device, 'explore');
        await expectText(device, 'explore-arc-none', /^Alle Kampagnen sind abgeschlossen\./, 'alle abgeschlossen');
      }
      await openCampaign(b, SITE);
      await shown(b, 'campaign-reopen').click();
      for (const device of [a, b]) {
        await expectArc(device, SITE, `3 Quests aus „${SITE}“ erledigen`, '0 von 3 Quests', new RegExp(`^${timeLineOf(today)}$`));
      }
    });

    await step('A hakt die drei Quests der Mission „Startseite“ ab: „Geschafft“ auf B, Tippen öffnet die Kampagne; eine Kampagne dieser Woche ändert den Arc nicht', async () => {
      await openTab(a, 'quests');
      for (const title of QUESTS) {
        await shown(a, `quest-check-${await questId(a, title)}`).click();
      }
      await expectArc(b, SITE, `3 Quests aus „${SITE}“ erledigen`, '3 von 3 Quests', /^✓ Geschafft$/);
      if ((await b.page.getByTestId('explore-arc-bar').getAttribute('aria-valuenow')) !== '100') {
        throw new Error('B: Der Balken des geschafften Arcs steht bei 100 %');
      }
      await shown(b, 'explore-arc-open').click();
      await expectText(b, 'campaign-arc', new RegExp(`^Arc der Woche: 3 Quests aus „${SITE}“ erledigen, 3 von 3 Quests, geschafft$`), 'Arc im Screen');
      await openTab(a, 'quests');
      await shown(a, 'campaign-new').click();
      a.typed.add('Neue Idee');
      await shown(a, 'campaign-form-title').pressSequentially('Neue Idee', { delay: 15 });
      await shown(a, 'campaign-form-area-KNW').click();
      await shown(a, 'campaign-form-submit').click();
      await a.page.getByTestId('campaign-back').waitFor({ timeout: TIMEOUT });
      await a.page.getByTestId('campaign-progress').waitFor({ timeout: TIMEOUT });
      if ((await a.page.getByTestId('campaign-arc').count()) !== 0) {
        throw new Error('A: Arc im Screen einer Kampagne, die ihn nicht trägt');
      }
      for (const device of [a, b]) {
        await expectArc(device, SITE, `3 Quests aus „${SITE}“ erledigen`, '3 von 3 Quests', /^✓ Geschafft$/);
      }
    });

    await step('B stellt „Dezent“ ein: Der Arc ist auf beiden Geräten weg, auch im Screen der Kampagne', async () => {
      await setIntensity(b, 'subtle');
      for (const device of [b, a]) {
        await expectNoArc(device);
      }
      await openCampaign(a, SITE);
      await a.page.getByTestId('campaign-progress').waitFor({ timeout: TIMEOUT });
      if ((await a.page.getByTestId('campaign-arc').count()) !== 0) {
        throw new Error('A: Arc im Screen der Kampagne trotz „Dezent“');
      }
    });
  },
);

process.exit(passed ? 0 : 1);
