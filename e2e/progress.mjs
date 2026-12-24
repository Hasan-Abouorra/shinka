#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 8, Teil 1 (ADR 0029): Progress. Gerät A ist ein Smartphone,
 * Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird über die echte App, PowerSync
 * und die API:
 * - Progress ist ein eigener Tab; das Smartphone zeigt eine Spalte, der Desktop zwei.
 * - Ein neues Konto steht in allen fünf Stats auf Stufe 1, ohne Klasse und ohne Erfolge.
 * - Zwölf Wochen Vorgeschichte, die ein drittes Gerät hochlädt (Quests, Schritte, Karten, Sätze, Quellen
 *   und Rasttage), ergeben Stufen, Radar, Klasse, Titel, den Verlauf mit Vergleich und die Erfolge.
 * - Ein Tippen wählt den Bereich für den Verlauf und zeigt, wofür es einen Erfolg gibt; beides nur auf
 *   dem Gerät, auf dem getippt wurde.
 * - Eine auf Home abgehakte Quest zählt sofort in Progress, auch auf dem anderen Gerät.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/progress.mp4.
 */
import { randomBytes } from 'node:crypto';
import { API_URL, TIMEOUT, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-progress`;
const DESKTOP = { width: 1280, height: 800 };
const DAY_MS = 86_400_000;
const LIVE = 'Offline-Sync implementieren heute';
const MONTH_WORDS = ['keinen', 'einen', 'zwei', 'drei'];

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('home-episode').waitFor({ timeout: TIMEOUT });
}

async function text(device, testId) {
  return device.page.getByTestId(testId).textContent({ timeout: 2_000 }).catch(() => null);
}

async function label(device, testId) {
  return device.page.getByTestId(testId).getAttribute('aria-label', { timeout: 2_000 }).catch(() => null);
}

async function waitFor(device, read, pattern, what, timeout) {
  let last = null;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    last = await read();
    if (pattern.test(last ?? '')) {
      return;
    }
    await pause(100);
  }
  throw new Error(`${device.id}, ${what}: erwartet ${pattern}, gefunden ${JSON.stringify(last)}`);
}

/** Wartet, bis ein Text passt; Progress zeichnet neu, sobald die Abfrage antwortet. */
function expectText(device, testId, pattern, what, timeout = 5_000) {
  return waitFor(device, () => text(device, testId), pattern, what, timeout);
}

function expectLabel(device, testId, pattern, what, timeout = 5_000) {
  return waitFor(device, () => label(device, testId), pattern, what, timeout);
}

function exact(value) {
  return new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

async function pressed(device, testId) {
  return (await device.page.getByTestId(testId).getAttribute('aria-pressed', { timeout: 2_000 }).catch(() => null)) === 'true';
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

/** „Heute“ des Geräts in seiner Zeitzone, wie die App es rechnet. */
function todayOf(device) {
  return device.page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  });
}

const utcOf = (day) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (day, days) => dayOf(utcOf(day) + days * DAY_MS);
const mondayOf = (day) => addDays(day, -((new Date(utcOf(day)).getUTCDay() + 6) % 7));
const noonOf = (day) => utcOf(day) + 12 * 3_600_000;

/** UUIDv7 für eine Zeile, die ein drittes Gerät hochlädt. */
function uuidV7(ms) {
  const bytes = randomBytes(16);
  for (let index = 0; index < 6; index += 1) {
    bytes[index] = Number((BigInt(ms) >> BigInt(8 * (5 - index))) & 0xffn);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Lädt Zeilen mit Sitzung und Geräte-ID eines Geräts hoch, wie die App es täte. */
async function upload(device, operations) {
  const { session, deviceId } = await device.session();
  const response = await fetch(`${API_URL}/v1/sync/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${session.accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId, operations }),
  });
  if (!response.ok) {
    throw new Error(`Upload: ${response.status}`);
  }
  const results = (await response.json()).results;
  if (results.length !== operations.length || results.some((result) => result.status !== 'APPLIED')) {
    throw new Error(`Upload nicht angenommen: ${JSON.stringify(results.filter((result) => result.status !== 'APPLIED'))}`);
  }
}

function event(type, day, payload, dedupKey = null) {
  const at = noonOf(day);
  return { op: 'PUT', table: 'events', id: uuidV7(at), data: { type, occurred_at: new Date(at).toISOString(), local_day: day, dedup_key: dedupKey, payload: { v: 1, ...payload } } };
}

/**
 * Vorgeschichte relativ zu heute (W1 ist die Vorwoche, W11 elf Wochen zurück):
 * - Development: W11 bis W9 je zwei erledigte Quests (20 XP), W8 bis W1 je fünf (50 XP), dazu drei
 *   Schritte in W10 (60 XP). Zusammen 520 XP, Stufe 2 mit 120 von 600; W8 bis W1 erreichen das Wochenziel.
 * - Languages: 40 verschiedene Karten in W2 (80 XP). Fitness: zwei Sätze Bankdrücken in W3, der zweite
 *   schwerer (10 XP und die erste Bestleistung). Knowledge: eine von zwei Quellen ganz gelesen.
 * - Drei Rasttage an Wochenenden aus W8 bis W1, alle im selben Monat und ohne Fortschritt.
 */
function history(today, deviceId, userId) {
  const thisMonday = mondayOf(today);
  const week = (n) => addDays(thisMonday, -7 * n);
  const events = [];
  for (let n = 11; n >= 1; n -= 1) {
    for (let offset = 0; offset < (n >= 9 ? 2 : 5); offset += 1) {
      const questId = uuidV7(noonOf(addDays(week(n), offset)));
      events.push(event('quest.completed', addDays(week(n), offset), { questId, occurrence: 'once', stat: 'DEV', effortMinutes: 0 }, `quest.completed:${questId}:once`));
    }
  }
  const devQuest = uuidV7(noonOf(week(10)));
  for (let index = 0; index < 3; index += 1) {
    const itemId = uuidV7(noonOf(week(10)) + index);
    events.push(event('dev.step_completed', week(10), { questId: devQuest, itemId }, `dev.step_completed:${itemId}`));
  }
  for (let index = 0; index < 40; index += 1) {
    events.push(event('language.card_reviewed', week(2), { cardId: uuidV7(noonOf(week(2)) + index), rating: 3, method: 'flashcard' }));
  }

  const weekend = [];
  for (let n = 8; n >= 1; n -= 1) {
    weekend.push(addDays(week(n), 5), addDays(week(n), 6));
  }
  const byMonth = new Map();
  for (const day of weekend) {
    byMonth.set(day.slice(0, 7), [...(byMonth.get(day.slice(0, 7)) ?? []), day]);
  }
  const restDays = [...byMonth.values()].find((days) => days.length >= 3).slice(0, 3);
  for (const day of restDays) {
    events.push(event('rhythm.rest_day_set', day, { day, rest: true }));
  }

  let counter = 0;
  const now = Date.now();
  const lww = (table, id, data) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${deviceId}`;
    const at = new Date(now).toISOString();
    return {
      op: 'PUT',
      table,
      id,
      data: { ...(userId ? { user_id: userId } : {}), ...data, field_versions: { '*': stamp }, created_at: at, updated_at: at },
    };
  };
  const fitQuest = uuidV7(noonOf(week(3)) - 1);
  const knwQuest = uuidV7(noonOf(week(3)) - 2);
  const rows = [
    lww('quests', fitQuest, { title: 'Bankdrücken', lens: 'fitness', status: 'open', priority: 0, tags: [], payload: { v: 1 }, payload_version: 1 }),
    lww('quests', knwQuest, {
      title: 'Weimarer Republik verstehen',
      lens: 'knowledge',
      status: 'open',
      priority: 0,
      tags: [],
      payload: { v: 1, researchQuestion: 'Warum scheiterte die Weimarer Republik?' },
      payload_version: 1,
    }),
  ];
  for (const [day, weightKg] of [
    [week(3), 60],
    [addDays(week(3), 2), 62.5],
  ]) {
    const id = uuidV7(noonOf(day));
    rows.push(
      lww('quest_items', id, {
        quest_id: fitQuest,
        kind: 'set',
        position: 0,
        done: true,
        payload: { v: 2, exercise: 'Bankdrücken', occurrence: 'once', reps: 5, weightKg },
        payload_version: 2,
      }),
    );
    events.push(event('fitness.set_logged', day, { questId: fitQuest, itemId: id, reps: 5, weightKg }, `fitness.set_logged:${id}`));
  }
  for (const [position, title, pagesTotal, pagesRead] of [
    [0, 'Weimar 1918 bis 1933', 120, 120],
    [1, 'Die überforderte Republik', 200, 50],
  ]) {
    rows.push(
      lww('quest_items', uuidV7(noonOf(week(3)) + position), {
        quest_id: knwQuest,
        kind: 'source',
        position,
        done: false,
        payload: { v: 2, title, sourceType: 'book', pagesTotal, pagesRead },
        payload_version: 2,
      }),
    );
  }
  const keptThisMonth = restDays.filter((day) => day.startsWith(today.slice(0, 7))).length;
  return { rows, events, keptThisMonth };
}

function restText(count) {
  return count === 0
    ? 'Rasttage zählen mit: Ein eingeplanter Rasttag hält den Wochenrhythmus wie ein aktiver Tag. Fortschritt entsteht auch in der Erholung.'
    : `Rasttage zählen mit: Diesen Monat hast du ${MONTH_WORDS[count]} eingehalten. Fortschritt entsteht auch in der Erholung.`;
}

const LEVELS_NOW = 'Stufen jetzt: Development 2, Fitness 1, Languages 1, Knowledge 1, Growth 1.';
const LEVELS_START = 'Development 1, Fitness 1, Languages 1, Knowledge 1, Growth 1';

const passed = await runScenario(
  {
    name: 'progress',
    title: 'Progress',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 5,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    let today = '';
    let seeded = null;

    await step('Beide melden sich an und öffnen Progress: A zeigt eine Spalte, B zwei; ein neues Konto steht überall auf Stufe 1', async () => {
      await signInApp(a);
      await signInApp(b);
      today = await todayOf(a);
      if ((await todayOf(b)) !== today) {
        throw new Error('Beide Geräte brauchen denselben Tag');
      }
      for (const device of [a, b]) {
        await device.page.getByTestId('tab-progress').click();
        await expectText(device, 'progress-overall', /^5$/, 'Gesamtstufe eines neuen Kontos', TIMEOUT);
        await expectText(device, 'progress-identity', /^Deine Klasse zeigt sich, sobald zwei Bereiche XP haben\.$/, 'ohne Klasse');
        await expectText(device, 'progress-achievements-count', /^0 von 6$/, 'keine Erfolge');
        await expectText(device, 'progress-history-title', /^Development: XP pro Woche$/, 'Verlauf zuerst für Development');
        await expectText(device, 'progress-history-finding', /^In den letzten zwölf Wochen noch keine XP in Development\.$/, 'Verlauf ohne XP');
        await expectLabel(device, 'progress-radar', exact(`Stufen jetzt: ${LEVELS_START}. Vor vier Wochen: ${LEVELS_START}.`), 'Radar');
        await expectText(device, 'progress-rest', exact(restText(0)), 'Satz zu den Rasttagen');
      }
      if (!(await visible(a, 'progress-single')) || (await visible(a, 'progress-right'))) {
        throw new Error('A: Auf dem Smartphone steht Progress in einer Spalte');
      }
      const status = await box(b, 'progress-status');
      const historyBox = await box(b, 'progress-history');
      if (historyBox.x < status.x + status.width || Math.abs(historyBox.y - status.y) > 4) {
        throw new Error(`B: Der Verlauf steht rechts neben dem Statusfenster (${JSON.stringify({ status, history: historyBox })})`);
      }
    });

    await step('Ein drittes Gerät lädt zwölf Wochen Vorgeschichte hoch: Stufen, Radar, Klasse, Titel, Verlauf und Erfolge stimmen auf beiden Geräten', async () => {
      const { session, deviceId } = await a.session();
      seeded = history(today, deviceId, session.userId);
      await upload(a, seeded.rows);
      await upload(a, seeded.events);
      for (const device of [a, b]) {
        await expectText(device, 'progress-xp-DEV', /^120 von 600 XP, \+0 diese Woche$/, 'Development', TIMEOUT);
        await expectText(device, 'progress-level-DEV', /^Stufe 2$/, 'Stufe Development');
        await expectText(device, 'progress-xp-LNG', /^80 von 400 XP, \+0 diese Woche$/, 'Languages', TIMEOUT);
        await expectText(device, 'progress-xp-FIT', /^10 von 400 XP, \+0 diese Woche$/, 'Fitness', TIMEOUT);
        await expectText(device, 'progress-xp-KNW', /^0 von 400 XP, \+0 diese Woche$/, 'Knowledge');
        await expectText(device, 'progress-overall', /^6$/, 'Gesamtstufe');
        await expectText(device, 'progress-identity', /^Klasse Glyphenweber, Titel „Der Beständige“$/, 'Klasse und Titel', TIMEOUT);
        await expectLabel(device, 'progress-radar', exact(`${LEVELS_NOW} Vor vier Wochen: ${LEVELS_START}.`), 'Radar mit Vorgeschichte');
        await expectLabel(device, 'progress-history-chart', /^Development, XP pro Woche: 20, 80, 20, 50, 50, 50, 50, 50, 50, 50, 50, 0$/, 'Säulen');
        await expectText(device, 'progress-history-finding', /^−7 % in den letzten sechs Wochen gegenüber den sechs davor\.$/, 'Vergleich');
        await expectText(device, 'progress-achievements-count', /^3 von 6$/, 'Erfolge', TIMEOUT);
        await expectText(device, 'progress-achievement-state-steps', /^3 von 10$/, 'Zehn Schritte');
        await expectText(device, 'progress-achievement-state-record', /^62,5 kg × 5$/, 'Bestleistung', TIMEOUT);
        await expectText(device, 'progress-achievement-state-cards', /^40 von 100$/, '100 Karten');
        await expectText(device, 'progress-achievement-state-sources', /^1 von 5$/, 'Fünf Quellen', TIMEOUT);
        await expectText(device, 'progress-achievement-state-steady', /^freigeschaltet$/, 'Der Beständige');
        await expectText(device, 'progress-achievement-state-rested', /^freigeschaltet$/, 'Ausgeruht');
        await expectText(device, 'progress-rest', exact(restText(seeded.keptThisMonth)), 'Rasttage diesen Monat');
      }
    });

    await step('A wählt Languages: Der Verlauf zeigt Languages ohne Vergleich mit leeren Wochen, B bleibt bei Development', async () => {
      await a.page.getByTestId('progress-stat-LNG').click();
      await expectText(a, 'progress-history-title', /^Languages: XP pro Woche$/, 'Verlauf für Languages');
      await expectLabel(a, 'progress-history-chart', /^Languages, XP pro Woche: 0, 0, 0, 0, 0, 0, 0, 0, 0, 80, 0, 0$/, 'Säulen Languages');
      await expectText(a, 'progress-history-finding', /^In den sechs Wochen davor gab es in Languages noch keine XP\.$/, 'Languages ohne frühe Wochen');
      if (!(await pressed(a, 'progress-stat-LNG')) || (await pressed(a, 'progress-stat-DEV'))) {
        throw new Error('A: Languages ist gewählt, Development nicht mehr');
      }
      await pause(500);
      await expectText(b, 'progress-history-title', /^Development: XP pro Woche$/, 'B wählt selbst');
    });

    await step('A tippt auf „Fünf Quellen“, dann auf „Der Beständige“: Der passende Satz erscheint; ein zweites Tippen blendet ihn aus', async () => {
      await a.page.getByTestId('progress-achievement-sources').click();
      await expectText(a, 'progress-achievement-detail', /^Lies fünf Quellen vollständig\. Eine ist geschafft\.$/, 'Satz zum Erfolg');
      if (!(await pressed(a, 'progress-achievement-sources'))) {
        throw new Error('A: „Fünf Quellen“ ist gewählt');
      }
      await a.page.getByTestId('progress-achievement-steady').click();
      await expectText(a, 'progress-achievement-detail', /^Acht Wochen in Folge im Wochenrhythmus\. Dieser Titel steht jetzt in deinem Statusfenster\.$/, 'anderer Erfolg');
      await a.page.getByTestId('progress-achievement-steady').click();
      await eventually('A: Der Satz ist ausgeblendet', async () => !(await visible(a, 'progress-achievement-detail')), 5_000);
    });

    await step('A erfasst auf Home eine Dev-Quest für heute und hakt sie dort ab: Progress zählt sie auf beiden Geräten', async () => {
      a.typed.add(LIVE);
      await a.page.getByTestId('tab-home').click();
      await a.page.getByTestId('home-capture').click({ timeout: TIMEOUT });
      await a.page.getByTestId('capture-input').pressSequentially(LIVE, { delay: 20 });
      await expectText(a, 'capture-lens', /Dev|Entwicklung/, 'Dev-Quest erkannt');
      await a.page.getByTestId('capture-submit').click();
      await a.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
      await a.page.getByTestId('capture-done').click();
      const checkbox = a.page.getByTestId('home-main-card').locator('[data-testid^="home-check-"]');
      await checkbox.click({ timeout: TIMEOUT });
      await expectText(a, 'home-toast', /^Erledigt: Offline-Sync implementieren$/, 'Abgehakt');
      await a.page.getByTestId('tab-progress').click();
      await a.page.getByTestId('progress-stat-DEV').click();
      for (const device of [a, b]) {
        await expectText(device, 'progress-xp-DEV', /^130 von 600 XP, \+10 diese Woche$/, 'Development mit der Quest von heute', TIMEOUT);
        await expectLabel(device, 'progress-history-chart', /^Development, XP pro Woche: 20, 80, 20, 50, 50, 50, 50, 50, 50, 50, 50, 10$/, 'Säule dieser Woche', TIMEOUT);
        await expectText(device, 'progress-history-finding', /^−4 % in den letzten sechs Wochen gegenüber den sechs davor\.$/, 'Vergleich mit heute');
      }
    });
  },
);

process.exitCode = passed ? 0 : 1;
