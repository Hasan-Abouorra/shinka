#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 9, Teil 3 (ADR 0038): Ziele der Kampagnen. Gerät A ist ein Smartphone,
 * Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - Ein Fitness-Ziel mit Start und Ziel; ungültige Eingaben nennt der Screen.
 * - Ein Satz in der Fitness-Lens bewegt den Abschnitt der Kampagne dort und die Karte auf dem anderen Gerät.
 * - Ein Ziel in Wörtern einer Sprache, die ein drittes Gerät mit bewerteten Karten hochlädt; Wochen in Serie.
 * - Erreicht, Abschließen und Wieder öffnen; abgeschlossene Kampagnen stehen hinten und fehlen in der Lens.
 * - Ein Wechsel des Bereichs entfernt das Ziel, auch beim Server.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter e2e/out/goals.mp4.
 */
import { addDays, upload, uuidV7 } from './explore-seed.mjs';
import { TIMEOUT, api, eventually, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-ziele`;
const DESKTOP = { width: 1280, height: 800 };
const BENCH = '100 kg Bankdrücken';
const WORDS = 'Spanisch-Grundwortschatz';
const RHYTHM = 'Gesunder Wochenrhythmus';
const TRAINING = 'Bankdrücken 3x5 mit 80 kg heute';
const CARD = '[data-testid^="campaign-card-"]:not([data-testid$="-line"]):not([data-testid$="-bar"])';
const LENS_GOAL = '[data-testid^="fitness-campaign-"]:not([data-testid$="-bar"]):not([data-testid$="-best"])';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('tab-quests').click();
  await device.page.getByTestId('campaigns').waitFor({ timeout: TIMEOUT });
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
  throw new Error(`${device.id}, ${what}: erwartet ${pattern}, gefunden ${JSON.stringify(last)}`);
}

async function type(device, testId, value) {
  if (!/^\d+([.,]\d+)?$/.test(value)) {
    device.typed.add(value);
  }
  const input = shown(device, testId);
  await input.fill('');
  await input.pressSequentially(value, { delay: 15 });
}

function card(device, title) {
  return device.page.locator(CARD, { hasText: title }).first();
}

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
  let last = null;
  await eventually(`${device.id}: Karte „${title}“ mit „${line}“ und ${percent} %`, async () => {
    last = await cardState(device, title);
    return last !== null && last.line === line && last.percent === String(percent);
  }).catch((error) => {
    throw new Error(`${error.message}; zuletzt ${JSON.stringify(last)}`);
  });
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

async function newCampaign(device, title, stat) {
  await backTo(device, 'campaigns');
  await shown(device, 'campaign-new').click();
  await type(device, 'campaign-form-title', title);
  await shown(device, `campaign-form-area-${stat}`).click();
  await shown(device, 'campaign-form-submit').click();
  await device.page.getByTestId('goal').waitFor({ timeout: TIMEOUT });
}

async function openCampaign(device, title) {
  await backTo(device, 'campaigns');
  await card(device, title).click({ timeout: TIMEOUT });
  await device.page.getByTestId('campaign-back').waitFor({ timeout: TIMEOUT });
}

/** Gleiches JSON unabhängig von der Reihenfolge der Schlüssel; PostgreSQL ordnet sie in `jsonb` selbst. */
function sameJson(left, right) {
  const sorted = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
      : value;
  return JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));
}

async function serverCampaign(device, title) {
  return (await api(device, 'GET', '/v1/account/export')).tables.campaigns.find((row) => row.title === title) ?? null;
}

function lensGoal(device) {
  return device.page.locator(`${LENS_GOAL} >> visible=true`).first();
}

/** Kennung des Abschnitts der Kampagne in der Fitness-Lens, etwa `fitness-campaign-<id>`. */
async function lensGoalId(device) {
  await lensGoal(device).waitFor({ timeout: TIMEOUT });
  return lensGoal(device).getAttribute('data-testid');
}

function todayOf(device) {
  return device.page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  });
}

async function openTraining(device) {
  await backTo(device, 'campaigns');
  const row = device.page.locator('[data-testid^="quest-row-"]', { hasText: 'Bankdrücken' }).first();
  const id = (await row.getAttribute('data-testid', { timeout: TIMEOUT })).replace('quest-row-', '');
  await shown(device, `quest-open-${id}`).click();
  await device.page.getByTestId('fitness-lens').waitFor({ timeout: TIMEOUT });
}

/** Eine Sprache mit drei Einträgen, zwei davon mit einer Bewertung, wie von einem dritten Gerät (ADR 0038, Punkt 1). */
function languageSeed(today, deviceId) {
  let counter = 0;
  const now = Date.now();
  const lww = (table, data, id = uuidV7(now + counter + 1)) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id, data: { ...data, field_versions: { '*': stamp } } };
  };
  const languageId = uuidV7(now - 1);
  const daily = lww('quests', {
    title: 'Spanisch',
    lens: 'language',
    status: 'open',
    priority: 0,
    tags: [],
    payload: { v: 1, languageId },
    payload_version: 1,
    recurrence_rule: 'FREQ=DAILY',
    due_on: today,
  });
  const template = lww('vocab_templates', {
    language_id: languageId,
    payload: {
      v: 1,
      fields: [
        { key: 'word', label: 'Wort', required: true, script: 'target' },
        { key: 'meaning', label: 'Bedeutung', required: true, script: 'base' },
      ],
      forward: { front: ['word'], back: ['meaning'] },
      reverse: { front: ['meaning'], back: ['word'] },
      answers: ['word'],
    },
    payload_version: 1,
  });
  const language = lww(
    'languages',
    { name: 'Spanisch', code: 'es', base_language: 'de', new_cards_per_day: 2, desired_retention: 90, ignore_marks: false, daily_quest_id: daily.id },
    languageId,
  );
  const entry = (word, meaning) =>
    lww('vocab_entries', {
      language_id: languageId,
      template_id: template.id,
      payload: { v: 1, fields: [{ key: 'word', value: word }, { key: 'meaning', value: meaning }] },
      payload_version: 1,
      tags: [],
    });
  const entries = [entry('el árbol', 'der Baum'), entry('beber', 'trinken'), entry('comer', 'essen')];
  const cards = entries.map((row) => lww('cards', { entry_id: row.id, direction: 'forward' }));
  const yesterday = addDays(today, -1);
  const reviews = cards.slice(0, 2).map((row) => ({
    op: 'PUT',
    table: 'review_logs',
    id: uuidV7(),
    data: { card_id: row.id, rating: 3, method: 'flashcard', reviewed_at: `${yesterday}T09:00:00.000Z`, local_day: yesterday, duration_ms: 4000 },
  }));
  return [daily, language, template, ...entries, ...cards, ...reviews];
}

const passed = await runScenario(
  {
    name: 'goals',
    title: 'Ziele der Kampagnen',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 5,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step(`A legt „${BENCH}“ mit dem Ziel 100 kg ab 60 kg an; ungültige Eingaben nennt der Screen, B zeigt „Noch kein Satz“`, async () => {
      await signInApp(a);
      await signInApp(b);
      await newCampaign(a, BENCH, 'FIT');
      await expectText(a, 'goal-current', /^Noch kein Ziel\./, 'Ohne Ziel');
      await expectText(a, 'campaign-progress', /^Noch keine Quests$/, 'Ohne Ziel zählen die Quests');
      await type(a, 'goal-exercise', 'Bankdrücken');
      await type(a, 'goal-start', '100');
      await type(a, 'goal-target', '60');
      await shown(a, 'goal-save').click();
      await expectText(a, 'goal-error', /^Das Ziel liegt über dem Start\.$/, 'Ziel unter dem Start');
      await type(a, 'goal-start', '60');
      await type(a, 'goal-target', '100');
      await shown(a, 'goal-save').click();
      await expectText(a, 'goal-current', /^100 kg Bankdrücken, Start 60 kg$/, 'Gesetztes Ziel');
      await expectText(a, 'campaign-progress', /^Noch kein Satz, Start 60 kg$/, 'Stand ohne Satz');
      await expectCard(b, BENCH, 'Noch kein Satz, Start 60 kg', 0);
      await eventually('Der Server hat das Ziel', async () => {
        const row = await serverCampaign(b, BENCH);
        return sameJson(row?.goal, { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 });
      });
    });

    await step(`A erfasst „${TRAINING}“ und schließt einen Satz ab: Lens und Karte auf B zeigen „Bestleistung 80 kg“, 50 %`, async () => {
      await backTo(a, 'campaigns');
      await shown(a, 'capture-open').click();
      await type(a, 'capture-input', TRAINING);
      await eventually('A erkennt Fitness', async () => (await text(a, 'capture-lens')) === 'Fitness', 5_000);
      await shown(a, 'capture-submit').click();
      await shown(a, 'capture-done').click({ timeout: TIMEOUT });
      await openTraining(a);
      const section = await lensGoalId(a);
      await expectText(a, section, new RegExp(`^Kampagne: ${BENCH}Start 60 kgNoch kein SatzZiel 100 kg$`), 'Lens ohne Satz');
      await shown(a, 'fitness-log').click();
      await expectText(a, `${section}-best`, /^Bestleistung 80 kg$/, 'Lens nach dem Satz');
      if ((await a.page.getByTestId(`${section}-bar`).getAttribute('aria-valuenow')) !== '50') {
        throw new Error('Der Balken in der Lens steht bei 50 %');
      }
      await expectCard(b, BENCH, 'Bestleistung 80 kg', 50);
    });

    await step(`Ein drittes Gerät lädt Spanisch mit zwei bewerteten von drei Wörtern hoch; B setzt für „${WORDS}“ 4 Wörter, für „${RHYTHM}“ 2 Wochen`, async () => {
      await upload(a, languageSeed(await todayOf(a), (await a.session()).deviceId));
      await newCampaign(b, WORDS, 'LNG');
      await eventually('B kennt Spanisch', async () => (await b.page.getByTestId('goal-language-option').filter({ hasText: 'Spanisch' }).count()) > 0);
      await b.page.getByTestId('goal-language-option').filter({ hasText: 'Spanisch' }).click();
      await type(b, 'goal-words', '4');
      await shown(b, 'goal-save').click();
      await expectText(b, 'goal-current', /^4 Wörter in Spanisch$/, 'Ziel in Wörtern');
      await expectText(b, 'campaign-progress', /^2 von 4 Wörtern$/, 'Gelernte Wörter');
      await backTo(a, 'campaigns');
      await expectCard(a, WORDS, '2 von 4 Wörtern', 50);

      await newCampaign(b, RHYTHM, 'GRW');
      await type(b, 'goal-weeks', '2');
      await shown(b, 'goal-save').click();
      await expectText(b, 'goal-current', /^2 Wochen in Serie$/, 'Ziel in Wochen');
      await expectText(b, 'campaign-progress', /^Noch keine Serie$/, 'Ohne Serie');
      await expectCard(a, RHYTHM, 'Noch keine Serie', 0);
    });

    await step('A schafft 100 kg: Ziel erreicht; B schließt die Kampagne ab, sie steht hinten und fehlt in der Lens; wieder geöffnet ist sie zurück', async () => {
      await openTraining(a);
      const section = await lensGoalId(a);
      for (let tap = 0; tap < 8; tap += 1) {
        await shown(a, 'fitness-weight-up').click();
      }
      await expectText(a, 'fitness-weight', /100/, 'Gewicht 100 kg');
      await shown(a, 'fitness-log').click();
      await expectText(a, `${section}-best`, /^Bestleistung 100 kg$/, 'Lens bei 100 kg');
      await backTo(b, 'campaigns');
      await expectCard(b, BENCH, 'Ziel erreicht · Bestleistung 100 kg', 100);
      await openCampaign(b, BENCH);
      await expectText(b, 'campaign-reached', /^Ziel erreicht\. Du kannst die Kampagne abschließen\.$/, 'Hinweis bei Erreicht');
      await shown(b, 'campaign-complete').click();
      await expectText(b, 'campaign-done', /^Abgeschlossen\./, 'Abgeschlossen');
      await eventually('A ohne Abschnitt der Kampagne in der Lens', async () => (await lensGoal(a).count()) === 0);
      await backTo(a, 'campaigns');
      await expectCard(a, BENCH, 'Abgeschlossen · Ziel erreicht · Bestleistung 100 kg', 100);
      const titles = await a.page.locator(CARD).evaluateAll((nodes) => nodes.map((node) => node.querySelector('[data-testid^="campaign-name-"]')?.textContent ?? null));
      if (titles.at(-1) !== BENCH) {
        throw new Error(`Die abgeschlossene Kampagne steht hinten: ${JSON.stringify(titles)}`);
      }
      await shown(b, 'campaign-reopen').click();
      await expectCard(a, BENCH, 'Ziel erreicht · Bestleistung 100 kg', 100);
    });

    await step('B wechselt den Bereich zu Entwicklung: Das Ziel ist weg, auch beim Server; die Karte zählt wieder die Quests', async () => {
      await shown(b, 'campaign-area-DEV').click();
      await expectText(b, 'campaign-message', /^Bereich gewechselt; das Ziel passte nicht mehr und ist entfernt\.$/, 'Hinweis beim Wechsel');
      if (await visible(b, 'goal')) {
        throw new Error('Entwicklung hat kein Ziel');
      }
      await expectCard(a, BENCH, 'Noch keine Mission', 0);
      await eventually('Der Server hat kein Ziel mehr', async () => {
        const row = await serverCampaign(a, BENCH);
        return row !== null && row.goal === null && row.stat === 'DEV' && row.status === 'active';
      });
    });
  },
);

process.exit(passed ? 0 : 1);
