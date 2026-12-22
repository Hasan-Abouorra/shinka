#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 6, Teil 1 (ADR 0024): die Sprach-Lens mit frei angelegten
 * Sprachen und Wiederholung nach FSRS. Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide
 * mit demselben Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - Die Schnellerfassung erkennt „Spanisch“ ohne angelegte Sprache und führt zum vorausgefüllten
 *   Formular; beim Anlegen entstehen Vorlage und tägliche Quest.
 * - Einträge mit Tags; aus jedem entstehen zwei Karten, die Rückrichtung kommt frühestens am nächsten Tag.
 * - Eintippen ignoriert Akzente; richtig zählt als Gut.
 * - Ohne Netz bewerten beide Geräte dieselbe Karte; danach liegen beide Bewertungen beim Server, und
 *   beide Geräte rechnen denselben Stand.
 * - Ist das Tagespensum geschafft, hakt sich die tägliche Quest selbst ab; XP: 2 LNG je Bewertung und
 *   10 für die Quest. Danach ist eine Bonusrunde möglich.
 * - Die API liefert die Vokabeln als CSV.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/language.mp4.
 */
import { randomBytes } from 'node:crypto';
import { API_URL, TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-language`;
const DESKTOP = { width: 1280, height: 800 };
const CAPTURE = 'Spanisch 2 neue Karten';

async function signInApp(device) {
  await device.page.getByTestId('login-name').pressSequentially(ACCOUNT, { delay: 25 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('tab-quests').click();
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

async function value(device, testId) {
  return device.page.getByTestId(testId).inputValue({ timeout: 2_000 }).catch(() => null);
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

async function fill(device, testId, content) {
  const input = device.page.getByTestId(testId);
  await input.fill('');
  if (!/^\d+$/.test(content)) {
    device.typed.add(content);
  }
  await input.pressSequentially(content, { delay: 20 });
}

/** Was vorn auf der aktuellen Karte steht; vorwärts das Wort, rückwärts die Bedeutung. */
async function front(device) {
  return (await text(device, 'card-front-word')) ?? (await text(device, 'card-front-meaning'));
}

async function addEntry(device, word, meaning, tags) {
  await fill(device, 'entry-field-word', word);
  await fill(device, 'entry-field-meaning', meaning);
  await fill(device, 'entry-tags', tags);
  await device.page.getByTestId('entry-save').click();
  await eventually(`${device.id} zeigt „${word}“ im Wortschatz`, async () =>
    (await device.page.getByTestId('language-vocabulary').textContent({ timeout: 2_000 }).catch(() => '')).includes(word),
  5_000);
}

/** Umdrehen und bewerten; wartet, bis die Lens die Bewertung zählt. */
async function rate(device, rating) {
  const before = Number(await text(device, 'language-ring-done'));
  await device.page.getByTestId('language-card').click();
  await device.page.getByTestId('language-card-back').waitFor({ timeout: 2_000 });
  await device.page.getByTestId(`language-rate-${rating}`).click();
  await eventually(`${device.id} zählt die Bewertung`, async () => Number(await text(device, 'language-ring-done')) === before + 1, 5_000);
}

async function typeAnswer(device, answer, verdict) {
  const before = Number(await text(device, 'language-ring-done'));
  await fill(device, 'language-answer', answer);
  await device.page.getByTestId('language-check').click();
  await expectText(device, 'language-verdict', verdict, 'Urteil zur getippten Antwort');
  await eventually(`${device.id} zählt die Bewertung`, async () => Number(await text(device, 'language-ring-done')) === before + 1, 5_000);
  await device.page.getByTestId('language-next').click();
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

async function exportCsv(device) {
  const { session } = await device.session();
  const response = await fetch(`${API_URL}/v1/account/export/vocabulary`, { headers: { authorization: `Bearer ${session.accessToken}` } });
  if (!response.ok) {
    throw new Error(`Export der Vokabeln: ${response.status}`);
  }
  // text() würde das Byte Order Mark entfernen; die Bytes zeigen, ob es da ist.
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    type: response.headers.get('content-type'),
    disposition: response.headers.get('content-disposition'),
    body: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
  };
}

function wordOf(entry) {
  return entry.payload?.fields?.find((field) => field.key === 'word')?.value ?? null;
}

/** Karte eines Eintrags aus dem JSON-Export des Servers. */
function cardOf(tables, word, direction) {
  const entry = tables.vocab_entries.find((candidate) => wordOf(candidate) === word);
  return entry === undefined ? undefined : tables.cards.find((card) => card.entry_id === entry.id && card.direction === direction);
}

const passed = await runScenario(
  {
    name: 'language',
    title: 'Sprach-Lens mit frei angelegten Sprachen und FSRS',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 11,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    let spanish = null;
    let done = 0;

    await step('Beide melden sich an; A erfasst „Spanisch 2 neue Karten“: Sprache erkannt, aber noch nicht angelegt', async () => {
      await signInApp(a);
      await signInApp(b);
      a.typed.add(CAPTURE);
      await a.page.getByTestId('capture-open').click({ timeout: TIMEOUT });
      await a.page.getByTestId('capture-input').pressSequentially(CAPTURE, { delay: 25 });
      await eventually('A erkennt Sprachen', async () => (await text(a, 'capture-lens')) === 'Sprachen', 5_000);
      await expectText(a, 'capture-language-needed', /Spanisch ist noch nicht angelegt/, 'Hinweis der Schnellerfassung');
    });

    await step('A legt Spanisch im vorausgefüllten Formular an; die tägliche Quest öffnet sich', async () => {
      await a.page.getByTestId('capture-language-new').click();
      await a.page.getByTestId('language-save').waitFor({ timeout: TIMEOUT });
      const form = [await value(a, 'language-name'), await value(a, 'language-code'), await value(a, 'language-cards'), await value(a, 'language-retention')];
      if (form.join('|') !== 'Spanisch|es|2|90') {
        throw new Error(`Formular nicht vorausgefüllt: ${form.join('|')}`);
      }
      await expectText(a, 'language-direction', /^Schreibrichtung: von links nach rechts$/, 'Schreibrichtung');
      await expectText(a, 'language-template', /^Wort, Bedeutung, Genus \(optional\), Konjugation \(optional\), Beispielsatz \(optional\)$/, 'Felder der Vorlage');
      await a.page.getByTestId('language-save').click();
      await a.page.getByTestId('language-lens').waitFor({ timeout: TIMEOUT });
      await expectText(a, 'language-goal', /^Noch keine Karten$/, 'Tagesziel ohne Karten');
      await expectText(a, 'detail-status', /^Täglich · hakt sich ab, sobald das Tagespensum geschafft ist$/, 'Status der täglichen Quest');
    });

    await step('A legt drei Einträge mit Tags an und ändert einen; zwei neue Karten stehen für heute an', async () => {
      await a.page.getByTestId('entry-add').click();
      await addEntry(a, 'árbol', 'Baum', 'Natur');
      await addEntry(a, 'beber', 'trinken', 'Verben');
      await addEntry(a, 'comer', 'essen', 'Verben, Essen');
      await a.page.getByTestId('entry-cancel').click();
      await expectText(a, 'language-goal', /^0 fällig · 2 neu$/, 'Tagespensum');
      await expectText(a, 'card-front-word', /^árbol$/, 'Erste Karte');
      const ids = await a.page.locator('[data-testid^="vocab-mastery-"]').allTextContents();
      if (ids.join(',') !== 'Neu,Neu,Neu') {
        throw new Error(`Alle drei Einträge sollten neu sein: ${ids.join(',')}`);
      }
      await a.page.getByTestId('vocab-tag-Natur').click();
      await eventually('Der Tag „Natur“ filtert den Wortschatz', async () => (await a.page.locator('[data-testid^="vocab-row-"]').count()) === 1, 5_000);
      await a.page.getByTestId('vocab-tag-Natur').click();
      await a.page.locator('[data-testid^="vocab-row-"]', { hasText: 'comer' }).click();
      await fill(a, 'entry-edit-field-example', 'Como pan.');
      await a.page.getByTestId('entry-edit-save').click();
      await eventually('A schließt die Bearbeitung', async () => !(await visible(a, 'entry-edit-save')), 5_000);
    });

    await step('B zeigt die tägliche Quest „Spanisch“ mit ihrem Pensum; abhaken geht nur über das Pensum', async () => {
      await eventually('B zeigt die Zeile von Spanisch', async () => /Sprachen · täglich · 0 fällig · 2 neu/.test((await row(b, 'Spanisch').textContent({ timeout: 2_000 }).catch(() => '')) ?? ''));
      spanish = await questId(b, 'Spanisch');
      await b.page.getByTestId(`quest-check-${spanish}`).click();
      await expectText(b, 'quest-toast', /^Spanisch hakt sich selbst ab, sobald das Tagespensum geschafft ist\.$/, 'Hinweis beim Abhaken');
      await pause(500);
      if (!/0 fällig · 2 neu/.test(await row(b, 'Spanisch').textContent())) {
        throw new Error('Die tägliche Quest darf sich nicht von Hand abhaken lassen');
      }
    });

    await step('Ein drittes Gerät hat „árbol“ gestern mit „Leicht“ bewertet; A zeigt nun die Rückrichtung „Baum“', async () => {
      const { tables } = await api(a, 'GET', '/v1/account/export');
      const card = cardOf(tables, 'árbol', 'forward');
      if (card === undefined) {
        throw new Error('Die Karte von árbol fehlt beim Server');
      }
      const yesterday = Date.now() - 86_400_000;
      const results = await upload(a, [
        {
          op: 'PUT',
          table: 'review_logs',
          id: uuidV7(yesterday),
          data: { card_id: card.id, rating: 4, method: 'flashcard', reviewed_at: new Date(yesterday).toISOString(), local_day: new Date(yesterday).toISOString().slice(0, 10) },
        },
      ]);
      if (results[0]?.status !== 'APPLIED') {
        throw new Error(`Bewertung von gestern nicht angenommen: ${JSON.stringify(results)}`);
      }
      await expectText(a, 'card-front-meaning', /^Baum$/, 'Rückrichtung von árbol', TIMEOUT);
      await expectText(a, 'language-goal', /^0 fällig · 2 neu$/, 'Tagespensum mit der Rückrichtung');
    });

    await step('A tippt „arbol“ ohne Akzent: richtig, zählt als Gut; vorwärts wird weiter umgedreht', async () => {
      await a.page.getByTestId('language-typing').click();
      await typeAnswer(a, 'arbol', /^Richtig · zählt als Gut/);
      await expectText(a, 'card-front-word', /^beber$/, 'Nächste Karte');
      if (await visible(a, 'language-answer')) {
        throw new Error('Vorwärts gibt es kein Eingabefeld');
      }
      done = 1;
      await expectText(a, 'language-xp', /^1 Bewertung heute · \+2 XP Languages$/, 'XP der Bewertung');
    });

    await step('Ohne Netz bewerten beide „beber“: A mit „Gut“, B in der geteilten Ansicht mit „Nochmal“', async () => {
      await b.page.getByTestId(`quest-open-${spanish}`).click();
      await b.page.getByTestId('language-lens').waitFor({ timeout: TIMEOUT });
      await eventually('B zeigt „beber“ vorn', async () => (await front(b)) === 'beber', TIMEOUT);
      await setOnline(a, false);
      await setOnline(b, false);
      await rate(a, 3);
      await rate(b, 1);
      done = 3;
      await expectText(a, 'language-ring-done', /^2$/, 'Bewertungen auf A ohne Netz');
      await expectText(b, 'language-ring-done', /^2$/, 'Bewertungen auf B ohne Netz');
    });

    await step('Wieder mit Netz: Beide Bewertungen liegen beim Server; beide Geräte rechnen denselben Stand', async () => {
      await setOnline(a, true);
      await setOnline(b, true);
      await eventually('A zählt alle Bewertungen', async () => (await text(a, 'language-ring-done')) === String(done));
      await eventually('B zählt alle Bewertungen', async () => (await text(b, 'language-ring-done')) === String(done));
      await eventually('A und B zeigen dieselbe Karte', async () => (await front(a)) === 'beber' && (await front(b)) === 'beber');
      await eventually('Der Server hat beide Bewertungen von „beber“', async () => {
        const { tables } = await api(a, 'GET', '/v1/account/export');
        const card = cardOf(tables, 'beber', 'forward');
        const ratings = tables.review_logs
          .filter((review) => review.card_id === card?.id)
          .sort((x, y) => Date.parse(x.reviewed_at) - Date.parse(y.reviewed_at))
          .map((review) => review.rating);
        const events = tables.events.filter((event) => event.type === 'language.card_reviewed').length;
        return ratings.join(',') === '3,1' && events === done;
      });
    });

    await step('A arbeitet das Pensum ab; die tägliche Quest hakt sich selbst ab und springt auf morgen', async () => {
      for (let round = 0; round < 10 && !(await visible(a, 'language-done')); round += 1) {
        if (await visible(a, 'language-answer')) {
          await typeAnswer(a, 'arbol', /^Richtig/);
        } else {
          await rate(a, 3);
        }
        done += 1;
      }
      await a.page.getByTestId('language-done').waitFor({ timeout: 2_000 });
      await expectText(a, 'language-message', /^Tagesziel erreicht\. Die tägliche Quest ist erledigt\.$/, 'Meldung zum Tagesziel');
      await expectText(a, 'language-goal', /^Tagesziel erreicht$/, 'Tagesziel');
      await b.page.getByTestId('detail-close').click();
      await eventually('B zeigt die Quest für morgen', async () => {
        const line = (await row(b, 'Spanisch').textContent({ timeout: 2_000 }).catch(() => '')) ?? '';
        return /Tagesziel erreicht/.test(line) && /morgen/.test(line);
      });
      await b.page.getByTestId('tab-home').click();
      // 2 LNG je Bewertung von heute, 10 für die Quest ohne geplante Dauer; die Bewertung von gestern kam ohne Ereignis.
      await eventually(`B zeigt ${2 * done + 10} XP Languages`, async () => new RegExp(`· ${2 * done + 10} XP$`).test((await text(b, 'home-xp-LNG')) ?? ''));
    });

    await step('A startet die Bonusrunde: „comer“ kommt dazu; die Quest zählt nicht noch einmal', async () => {
      await a.page.getByTestId('language-bonus').click();
      await expectText(a, 'card-front-word', /^comer$/, 'Karte der Bonusrunde');
      await rate(a, 4);
      done += 1;
      await a.page.getByTestId('language-done').waitFor({ timeout: 2_000 });
      await eventually(`B zeigt ${2 * done + 10} XP Languages`, async () => new RegExp(`· ${2 * done + 10} XP$`).test((await text(b, 'home-xp-LNG')) ?? ''));
    });

    await step('Die API liefert die Vokabeln als CSV mit allen Feldern der Vorlage und den Tags', async () => {
      const csv = await exportCsv(a);
      if (!/^text\/csv/i.test(csv.type ?? '') || !/filename="?shinka-vokabeln-\d{4}-\d{2}-\d{2}\.csv"?/.test(csv.disposition ?? '')) {
        throw new Error(`Falscher Typ oder Dateiname: ${csv.type}, ${csv.disposition}`);
      }
      const expected =
        '\uFEFFlanguage,code,word,meaning,gender,conjugation,example,tags\r\n' +
        'Spanisch,es,árbol,Baum,,,,Natur\r\n' +
        'Spanisch,es,beber,trinken,,,,Verben\r\n' +
        'Spanisch,es,comer,essen,,,Como pan.,Verben;Essen\r\n';
      if (csv.body !== expected) {
        throw new Error(`CSV weicht ab: ${JSON.stringify(csv.body)}`);
      }
    });
  },
);

process.exit(passed ? 0 : 1);
