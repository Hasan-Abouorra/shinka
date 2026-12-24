#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 7, Teil 1 (ADR 0027): Home mit Tagesepisode. Gerät A ist ein
 * Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird über die echte
 * App, PowerSync und die API:
 * - Die erste Episode heißt „Ein freier Tag“; das Smartphone zeigt eine Spalte, der Desktop drei.
 * - Quests aus dem Plus auf Home werden Hauptquest, Nebenquest und nächste Termine; der Titel der
 *   Episode entsteht aus ihren Stichwörtern und bleibt, wenn eine Quest abgehakt ist.
 * - Ein Tippen öffnet eine Quest: auf dem Smartphone als eigener Screen, auf dem Desktop daneben.
 * - Abhaken macht den Tag aktiv und füllt die Balance der Woche.
 * - Ein Rasttag ist ein Ereignis ohne Schlüssel und ohne XP; Zurücknehmen gilt auf beiden Geräten,
 *   auch wenn A dabei ohne Netz war.
 * - Fortschritt aus der Vorwoche zählt die Episode ab dem ersten Tag und ergibt eine Serie von einer
 *   Woche, ohne die Balance dieser Woche zu ändern.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/home.mp4.
 */
import { randomBytes } from 'node:crypto';
import { API_URL, TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-home`;
const DESKTOP = { width: 1280, height: 800 };
const MAIN = 'Offline-Sync implementieren';
const SIDE = 'Kniebeugen';
const TITLE = 'Offline-Sync und Kniebeugen';
const DAY_MS = 86_400_000;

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

function exact(value) {
  return new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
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
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const weekdayOf = (day) => WEEKDAYS[new Date(utcOf(day)).getUTCDay()];

function dateLabelOf(day) {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(utcOf(day)));
}

async function box(device, testId) {
  const value = await device.page.getByTestId(testId).boundingBox();
  if (value === null) {
    throw new Error(`${device.id}: ${testId} ist nicht sichtbar`);
  }
  return value;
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

/** ID der Quest in einer Zeile von Home, etwa `home-side-row-<id>`. */
async function rowId(device, prefix, title) {
  const testId = await device.page.locator(`[data-testid^="${prefix}"]`, { hasText: title }).first().getAttribute('data-testid', { timeout: TIMEOUT });
  return testId.slice(prefix.length);
}

async function restButton(device) {
  return text(device, 'home-rest');
}

async function restEvents(device) {
  const { tables } = await api(device, 'GET', '/v1/account/export');
  return tables.events.filter((event) => event.type === 'rhythm.rest_day_set').sort((x, y) => x.occurred_at.localeCompare(y.occurred_at));
}

async function totals(device) {
  const values = {};
  for (const stat of ['DEV', 'FIT', 'LNG', 'KNW', 'GRW']) {
    values[stat] = [await text(device, `home-xp-${stat}`), await text(device, `home-week-${stat}`)];
  }
  return JSON.stringify(values);
}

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
  return (await response.json()).results;
}

const passed = await runScenario(
  {
    name: 'home',
    title: 'Home mit Tagesepisode',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 8,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    let today = '';

    await step('Beide melden sich an; die erste Episode heißt „Ein freier Tag“, A zeigt eine Spalte, B drei', async () => {
      await signInApp(a);
      await signInApp(b);
      today = await todayOf(a);
      if ((await todayOf(b)) !== today) {
        throw new Error('A und B rechnen mit verschiedenen Tagen');
      }
      for (const device of [a, b]) {
        await expectText(device, 'home-episode', /^第1話$/, 'Erste Episode');
        await expectText(device, 'home-date', exact(dateLabelOf(today)), 'Datum');
        await expectText(device, 'home-episode-title', /^Ein freier Tag$/, 'Titel ohne Quests');
        await expectText(device, 'home-greeting', /^(Gute Nacht|Guten Morgen|Guten Tag|Guten Abend)\. Heute steht nichts an\.$/, 'Begrüßung');
        await expectText(device, 'home-rhythm-text', /^0 von 5 Tagen geschafft\. Noch 5 Tage bis zum Wochenziel\.$/, 'Leere Woche');
        await expectText(device, 'home-streak', /^Noch keine Serie$/, 'Keine Serie');
        await expectText(device, 'home-upcoming', /Keine weiteren Termine\./, 'Keine Termine');
        await device.page.getByTestId('home-main-empty').waitFor({ timeout: TIMEOUT });
      }
      const phone = await Promise.all(['home-main-empty', 'home-rhythm', 'home-upcoming'].map((id) => box(a, id)));
      if (phone.some((item) => Math.abs(item.x - phone[0].x) > 2) || !(phone[0].y < phone[1].y && phone[1].y < phone[2].y)) {
        throw new Error(`Auf dem Smartphone stehen die Widgets in einer Spalte untereinander: ${JSON.stringify(phone)}`);
      }
      // Seit ADR 0028 ein Raster aus drei Spalten: Hauptquest (M) und Rhythmus (S) nebeneinander, die Termine (S) darunter.
      const [main, rhythm, upcoming] = await Promise.all(['home-widget-main', 'home-widget-rhythm', 'home-widget-upcoming'].map((id) => box(b, id)));
      const near = (x, y) => Math.abs(x - y) <= 2;
      if (!near(main.y, rhythm.y) || !near(main.width, 2 * rhythm.width + 18) || !near(upcoming.width, rhythm.width) || upcoming.y <= rhythm.y) {
        throw new Error(`Auf dem Desktop stehen die Widgets in einem Raster aus drei Spalten: ${JSON.stringify({ main, rhythm, upcoming })}`);
      }
      if (await b.page.getByTestId('home-capture').isVisible()) {
        throw new Error('Auf dem Desktop erstellt die Seitenleiste Quests, Home braucht kein Plus');
      }
    });

    await step(`A erfasst über das Plus auf Home vier Quests; Home zeigt „${MAIN}“ als Hauptquest, „${SIDE}“ als Nebenquest und zwei Termine`, async () => {
      for (const input of [`${MAIN} heute !!`, `${SIDE} 3x10 heute`, 'Wochenreview morgen', 'Steuererklärung übermorgen']) {
        await capture(a, input);
      }
      await expectText(a, 'home-main-title', exact(MAIN), 'Hauptquest mit der höchsten Priorität');
      const stage = await a.page.getByTestId('home-main-stage').getAttribute('aria-label', { timeout: TIMEOUT });
      if (stage !== 'Status: Backlog') {
        throw new Error(`Die Hauptquest steht im Backlog, gefunden ${stage}`);
      }
      await expectText(a, 'home-main-quest', /Entwicklung · P2.*fällig heute/, 'Bereich, Priorität und Termin der Hauptquest');
      // Vor dem Titel steht das Siegel des Bereichs, 鍛 für Fitness.
      await expectText(a, 'home-side-quests', new RegExp(`^鍛${SIDE}Fitness · 0 von 3 Sätzen$`), 'Nebenquest mit Sätzen');
      await expectText(a, 'home-greeting', /Zwei Quests stehen heute an\.$/, 'Zwei Quests heute');
      await expectText(a, 'home-episode-title', exact(TITLE), 'Titel aus den Stichwörtern');
      const rows = await a.page.locator('[data-testid^="home-upcoming-row-"]').allTextContents();
      if (rows.length !== 2 || !/Wochenreview.*morgen$/.test(rows[0]) || !/Steuererklärung.*Allgemein, in 2 Tagen$/.test(rows[1])) {
        throw new Error(`Nächste Termine: ${JSON.stringify(rows)}`);
      }
      if (!rows[0].startsWith(`${weekdayOf(addDays(today, 1))}${Number(addDays(today, 1).slice(8))}.`)) {
        throw new Error(`Der erste Termin nennt Wochentag und Tag von morgen: ${rows[0]}`);
      }
      await expectText(b, 'home-episode-title', exact(TITLE), 'Titel auf dem Desktop', TIMEOUT);
      await expectText(b, 'home-main-title', exact(MAIN), 'Hauptquest auf dem Desktop', TIMEOUT);
    });

    await step('Ein Tippen öffnet eine Quest: auf dem Smartphone als eigener Screen, auf dem Desktop rechts neben der Liste', async () => {
      await a.page.getByTestId('home-main-quest').click();
      await a.page.getByTestId('detail-back').waitFor({ timeout: TIMEOUT });
      if ((await a.page.getByTestId('detail-title').inputValue()) !== MAIN) {
        throw new Error('A zeigt die Details der Hauptquest');
      }
      await a.page.getByTestId('detail-back').click();
      await a.page.getByTestId('home-main-quest').waitFor({ timeout: TIMEOUT });
      const id = await rowId(b, 'home-side-row-', SIDE);
      await b.page.getByTestId(`home-side-row-${id}`).click();
      await b.page.getByTestId('detail-close').waitFor({ timeout: TIMEOUT });
      await eventually('B zeigt die Nebenquest neben der Liste', async () => (await b.page.getByTestId('detail-title').inputValue()) === SIDE, 5_000);
      await b.page.getByTestId(`quest-row-${id}`).waitFor({ timeout: TIMEOUT });
      await b.page.getByTestId('tab-home').click();
      await b.page.getByTestId('home-rhythm').waitFor({ timeout: TIMEOUT });
    });

    await step(`A hakt „${SIDE}“ ab; Home zählt heute als aktiv, die Balance zeigt 10 XP Fitness, der Titel bleibt`, async () => {
      const id = await rowId(a, 'home-side-row-', SIDE);
      await a.page.getByTestId('tab-quests').click();
      await a.page.getByTestId(`quest-check-${id}`).click({ timeout: TIMEOUT });
      await expectText(a, 'quest-toast', new RegExp(`^Erledigt: ${SIDE}$`), 'Abgehakt');
      await a.page.getByTestId('tab-home').click();
      await expectText(a, 'home-greeting', /Eine Quest steht heute an\.$/, 'Eine Quest übrig');
      if ((await a.page.getByTestId('home-side-quests').count()) !== 0) {
        throw new Error('Ohne weitere Quest für heute gibt es keine Nebenquests');
      }
      await expectText(a, 'home-episode-title', exact(TITLE), 'Titel bleibt nach dem Abhaken');
      await expectText(a, 'home-week-FIT', /^10 XP$/, 'Balance Fitness');
      await expectText(a, 'home-xp-FIT', /· 10 XP$/, 'Stufen Fitness');
      for (const device of [a, b]) {
        await expectText(device, 'home-rhythm-text', /^1 von 5 Tagen geschafft\. Noch 4 Tage bis zum Wochenziel\.$/, 'Ein aktiver Tag', TIMEOUT);
        const label = await device.page.getByTestId(`home-day-${weekdayOf(today)}`).getAttribute('aria-label');
        if (label !== `${weekdayOf(today)}: aktiv`) {
          throw new Error(`${device.id}: heute ist aktiv, gefunden ${label}`);
        }
      }
      await expectText(b, 'home-week-FIT', /^10 XP$/, 'Balance Fitness auf B', TIMEOUT);
    });

    await step('A trägt heute als Rasttag ein: Titel „Rasttag“, keine XP; B sieht es, der Server hat das Ereignis ohne Schlüssel', async () => {
      const before = await totals(a);
      await expectText(a, 'home-rest', /^Heute als Rasttag eintragen$/, 'Knopf vor dem Rasttag');
      await a.page.getByTestId('home-rest').click();
      await expectText(a, 'home-rest', /^Rasttag zurücknehmen$/, 'Knopf nach dem Rasttag');
      await expectText(a, 'home-episode-title', /^Rasttag$/, 'Titel am Rasttag');
      // Heute war schon aktiv; der Rasttag zählt den Tag nicht doppelt.
      await expectText(a, 'home-rhythm-text', /^1 von 5 Tagen geschafft\./, 'Ein gezählter Tag');
      if ((await totals(a)) !== before) {
        throw new Error('Ein Rasttag bringt keine XP');
      }
      await expectText(b, 'home-rest', /^Rasttag zurücknehmen$/, 'B sieht den Rasttag', TIMEOUT);
      await expectText(b, 'home-episode-title', /^Rasttag$/, 'Titel auf B', TIMEOUT);
      let events = [];
      await eventually('Der Server hat den Rasttag', async () => (events = await restEvents(a)).length === 1, TIMEOUT);
      const [event] = events;
      if (event.dedup_key !== null || event.local_day !== today || JSON.stringify(event.payload) !== JSON.stringify({ v: 1, day: today, rest: true })) {
        throw new Error(`Rasttag beim Server: ${JSON.stringify(event)}`);
      }
    });

    await step('B nimmt den Rasttag zurück; A zeigt wieder den Titel aus den Quests, der Server hat beide Änderungen', async () => {
      await b.page.getByTestId('home-rest').click();
      await expectText(b, 'home-rest', /^Heute als Rasttag eintragen$/, 'B nach dem Zurücknehmen');
      await expectText(a, 'home-rest', /^Heute als Rasttag eintragen$/, 'A nach dem Zurücknehmen', TIMEOUT);
      await expectText(a, 'home-episode-title', exact(TITLE), 'Titel ohne Rasttag', TIMEOUT);
      let events = [];
      await eventually('Der Server hat beide Änderungen', async () => (events = await restEvents(a)).length === 2, TIMEOUT);
      if (events.map((event) => event.payload.rest).join() !== 'true,false' || events.some((event) => event.dedup_key !== null)) {
        throw new Error(`Rasttage beim Server: ${JSON.stringify(events)}`);
      }
    });

    await step('Ohne Netz trägt A den Rasttag ein; A zeigt ihn sofort, B erst, wenn A wieder online ist', async () => {
      await setOnline(a, false);
      await a.page.getByTestId('home-rest').click();
      await expectText(a, 'home-rest', /^Rasttag zurücknehmen$/, 'A ohne Netz');
      await expectText(a, 'home-episode-title', /^Rasttag$/, 'Titel ohne Netz');
      await pause(2_000);
      if ((await restButton(b)) !== 'Heute als Rasttag eintragen') {
        throw new Error('B kennt den Rasttag erst, wenn A wieder online ist');
      }
      await setOnline(a, true);
      await expectText(b, 'home-rest', /^Rasttag zurücknehmen$/, 'B nach dem Abgleich', TIMEOUT);
      await expectText(b, 'home-episode-title', /^Rasttag$/, 'Titel auf B nach dem Abgleich', TIMEOUT);
    });

    await step('Ein drittes Gerät lädt die Vorwoche hoch, vier aktive Tage und einen Rasttag: Episode ab dem ersten Tag, Serie eine Woche, Balance nur diese Woche', async () => {
      const lastMonday = addDays(mondayOf(today), -7);
      const before = await text(a, 'home-week-DEV');
      const operations = [0, 1, 2, 3].map((offset) => {
        const day = addDays(lastMonday, offset);
        const questId = uuidV7(utcOf(day));
        const at = utcOf(day) + 12 * 3_600_000;
        return {
          op: 'PUT',
          table: 'events',
          id: uuidV7(at),
          data: {
            type: 'quest.completed',
            occurred_at: new Date(at).toISOString(),
            local_day: day,
            dedup_key: `quest.completed:${questId}:once`,
            payload: { v: 1, questId, occurrence: 'once', stat: 'DEV', effortMinutes: 0 },
          },
        };
      });
      const friday = addDays(lastMonday, 4);
      const at = utcOf(friday) + 12 * 3_600_000;
      operations.push({
        op: 'PUT',
        table: 'events',
        id: uuidV7(at),
        data: { type: 'rhythm.rest_day_set', occurred_at: new Date(at).toISOString(), local_day: friday, dedup_key: null, payload: { v: 1, day: friday, rest: true } },
      });
      const results = await upload(a, operations);
      if (results.length !== 5 || results.some((result) => result.status !== 'APPLIED')) {
        throw new Error(`Vorwoche nicht angenommen: ${JSON.stringify(results)}`);
      }
      const episode = (utcOf(today) - utcOf(lastMonday)) / DAY_MS + 1;
      for (const device of [a, b]) {
        await expectText(device, 'home-episode', new RegExp(`^第${episode}話$`), `Episode ab ${lastMonday}`, TIMEOUT);
        await expectText(device, 'home-streak', /^Serie: 1 Woche$/, 'Serie aus der Vorwoche', TIMEOUT);
        await expectText(device, 'home-xp-DEV', /· 40 XP$/, 'Stufen zählen die Vorwoche', TIMEOUT);
      }
      if ((await text(a, 'home-week-DEV')) !== before) {
        throw new Error('Die Balance zählt nur diese Woche');
      }
    });
  },
);

process.exitCode = passed ? 0 : 1;
