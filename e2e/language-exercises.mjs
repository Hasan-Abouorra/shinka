#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 6, Teil 3 (ADR 0026): Übungsformen und Import der Sprach-Lens.
 * Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird
 * über die echte App, PowerSync und die API:
 * - B importiert Vokabeln aus einer CSV im Format des Exports; die Vorschau zählt neue, doppelte und
 *   fremdsprachige Zeilen und nennt fehlerhafte. Ein zweiter Import derselben Datei legt nichts an.
 * - Lückentext aus dem Beispielsatz und Hören mit der Stimme des Browsers; beide zählen wie Eintippen.
 * - Multiple Choice: Eine falsche Wahl stellt die Karte zurück; eine richtige zählt sie für heute als
 *   erledigt, 1 LNG, ohne den Plan der Karte zu ändern.
 * - Zuordnen: Ein falsches Paar zählt nicht, jedes richtige wie Multiple Choice.
 * - Das Wiedererkennen der letzten Karte erreicht das Tagesziel; die tägliche Quest hakt sich ab.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/language-exercises.mp4.
 */
import { randomBytes } from 'node:crypto';
import { API_URL, TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-exercises`;
const DESKTOP = { width: 1280, height: 800 };
const CAPTURE = 'Spanisch 2 neue Karten';
const DAY = 86_400_000;

/** Wie der Export: Sprache, Code, Felder der Vorlage, Tags. Dazu ein Doppelter, eine andere Sprache und eine Zeile ohne Bedeutung. */
const CSV =
  '\uFEFFlanguage,code,word,meaning,gender,conjugation,example,tags\r\n' +
  'Spanisch,es,beber,trinken,,,Quiero beber agua.,Verben\r\n' +
  'Spanisch,es,comer,essen,,,,Verben;Essen\r\n' +
  'Spanisch,es,árbol,Baum,,,,Natur\r\n' +
  'Spanisch,es,casa,Haus,,,,\r\n' +
  'Spanisch,es,perro,Hund,,,,Tiere\r\n' +
  'Spanisch,es,gato,Katze,,,,Tiere\r\n' +
  'Spanisch,es,Beber,trinken,,,,\r\n' +
  'Französisch,fr,boire,trinken,,,,\r\n' +
  'Spanisch,es,agua,,,,,\r\n';

/** Karten, die vor einem Monat mit „Leicht“ gelernt wurden, in der Reihenfolge, in der sie heute fällig sind. */
const LEARNED = [
  ['beber', 'reverse'],
  ['comer', 'forward'],
  ['árbol', 'forward'],
  ['casa', 'forward'],
  ['perro', 'forward'],
  ['gato', 'forward'],
];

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
  const testId = await row(device, title).getAttribute('data-testid', {
    timeout: TIMEOUT,
  });
  return testId.replace('quest-row-', '');
}

async function text(device, testId) {
  return device.page
    .getByTestId(testId)
    .textContent({ timeout: 2_000 })
    .catch(() => null);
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
  return device.page
    .getByTestId(testId)
    .isVisible()
    .catch(() => false);
}

async function fill(device, testId, content) {
  const input = device.page.getByTestId(testId);
  await input.fill('');
  if (!/^\d+$/.test(content)) {
    device.typed.add(content);
  }
  await input.pressSequentially(content, { delay: 20 });
}

async function ring(device) {
  return Number(await text(device, 'language-ring-done'));
}

/** Tippt eine Antwort, prüft das Urteil und wartet, bis die Lens die Bewertung zählt. */
async function answer(device, content, verdict) {
  const before = await ring(device);
  await fill(device, 'language-answer', content);
  await device.page.getByTestId('language-check').click();
  await expectText(device, 'language-verdict', verdict, `Urteil zu „${content}“`);
  await eventually(`${device.id} zählt die Bewertung`, async () => (await ring(device)) === before + 1, 5_000);
  await device.page.getByTestId('language-next').click();
}

/** Antworten bei Multiple Choice, in der angezeigten Reihenfolge. */
async function choices(device) {
  return device.page.locator('[data-testid^="language-choice-"]').allTextContents();
}

async function choose(device, option) {
  await device.page
    .locator('[data-testid^="language-choice-"]', {
      hasText: new RegExp(`^${option}$`),
    })
    .click();
}

/** Wählt eine CSV über den Dateidialog des Browsers. */
async function pickCsv(device, name, content) {
  const chooser = device.page.waitForEvent('filechooser', { timeout: TIMEOUT });
  await device.page.getByTestId('language-import').click();
  await (
    await chooser
  ).setFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(content, 'utf8'),
  });
  await device.page.getByTestId('language-import-preview').waitFor({ timeout: TIMEOUT });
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
    headers: {
      authorization: `Bearer ${session.accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ deviceId, operations }),
  });
  if (!response.ok) {
    throw new Error(`Upload: ${response.status}`);
  }
  return (await response.json()).results;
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
    name: 'language-exercises',
    title: 'Übungsformen und Import der Sprach-Lens',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 10,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    let spanish = null;
    const cards = new Map();

    await step('Beide melden sich an; A legt Spanisch ohne neue Karten am Tag an, damit nur gelernte Karten drankommen', async () => {
      await signInApp(a);
      await signInApp(b);
      a.typed.add(CAPTURE);
      await a.page.getByTestId('capture-open').click({ timeout: TIMEOUT });
      await a.page.getByTestId('capture-input').pressSequentially(CAPTURE, { delay: 25 });
      await expectText(a, 'capture-language-needed', /Spanisch ist noch nicht angelegt/, 'Hinweis der Schnellerfassung');
      await a.page.getByTestId('capture-language-new').click();
      await a.page.getByTestId('language-save').waitFor({ timeout: TIMEOUT });
      await fill(a, 'language-cards', '0');
      await a.page.getByTestId('language-save').click();
      await a.page.getByTestId('language-lens').waitFor({ timeout: TIMEOUT });
      await expectText(a, 'language-goal', /^Noch keine Karten$/, 'Tagesziel ohne Karten');
      // Ohne Karten gibt es noch keine Übungsformen.
      if (await visible(a, 'language-mode-cloze')) {
        throw new Error('Ohne Karten darf die Leiste der Übungsformen fehlen');
      }
    });

    await step('B wählt eine CSV wie aus dem Export: 6 neu, 1 doppelt, 1 andere Sprache, Zeile 10 ohne Bedeutung', async () => {
      await eventually('B zeigt die Zeile von Spanisch', async () => (await row(b, 'Spanisch').count()) > 0);
      spanish = await questId(b, 'Spanisch');
      await b.page.getByTestId(`quest-open-${spanish}`).click();
      await b.page.getByTestId('language-lens').waitFor({ timeout: TIMEOUT });
      await pickCsv(b, 'vokabeln.csv', CSV);
      await expectText(b, 'language-import-summary', /^6 neu · 1 schon vorhanden · 1 in anderer Sprache$/, 'Vorschau des Imports');
      await expectText(b, 'language-import-problems', /^Zeile 10: Bedeutung fehlt\.$/, 'Hinweise der Vorschau');
      await expectText(b, 'language-import-confirm', /^6 Einträge importieren$/, 'Knopf zum Importieren');
      // Erst „Importieren“ speichert; bis dahin bleibt der Wortschatz leer.
      await pause(500);
      if ((await b.page.locator('[data-testid^="vocab-row-"]').count()) !== 0) {
        throw new Error('Die Vorschau darf nichts speichern');
      }
    });

    await step('B importiert; A sieht die sechs Einträge mit Tags; derselbe Import noch einmal legt nichts an', async () => {
      await b.page.getByTestId('language-import-confirm').click();
      await expectText(b, 'language-import-done', /^6 Einträge importiert, dazu 12 Karten\.$/, 'Meldung zum Import', TIMEOUT);
      await eventually('A zeigt sechs Einträge', async () => (await a.page.locator('[data-testid^="vocab-row-"]').count()) === 6, TIMEOUT);
      await a.page.getByTestId('vocab-tag-Tiere').click();
      await eventually('Der Tag „Tiere“ filtert den Wortschatz', async () => (await a.page.locator('[data-testid^="vocab-row-"]').count()) === 2, 5_000);
      await a.page.getByTestId('vocab-tag-Tiere').click();
      await pickCsv(b, 'vokabeln.csv', CSV);
      await expectText(b, 'language-import-summary', /^0 neu · 7 schon vorhanden · 1 in anderer Sprache$/, 'Vorschau des zweiten Imports');
      if (await b.page.getByTestId('language-import-confirm').isEnabled()) {
        throw new Error('Ohne neue Einträge darf sich der Import nicht starten lassen');
      }
      await b.page.getByTestId('language-import-cancel').click();
      await b.page.getByTestId('language-import').waitFor({ timeout: 5_000 });
    });

    await step('Ein drittes Gerät hat vor einem Monat sechs Karten mit „Leicht“ gelernt; heute sind sie fällig', async () => {
      let tables = null;
      await eventually(
        'Der Server hat alle zwölf Karten',
        async () => {
          ({ tables } = await api(a, 'GET', '/v1/account/export'));
          return tables.cards.length === 12;
        },
        TIMEOUT,
      );
      const month = Date.now() - 30 * DAY;
      const operations = LEARNED.map(([word, direction], index) => {
        const card = cardOf(tables, word, direction);
        if (card === undefined) {
          throw new Error(`Die Karte ${word} ${direction} fehlt beim Server`);
        }
        cards.set(`${word} ${direction}`, card.id);
        const at = month + index * 60_000;
        return {
          op: 'PUT',
          table: 'review_logs',
          id: uuidV7(at),
          data: {
            card_id: card.id,
            rating: 4,
            method: 'flashcard',
            reviewed_at: new Date(at).toISOString(),
            local_day: new Date(at).toISOString().slice(0, 10),
          },
        };
      });
      const results = await upload(a, operations);
      if (results.length !== LEARNED.length || results.some((result) => result.status !== 'APPLIED')) {
        throw new Error(`Bewertungen vom letzten Monat nicht angenommen: ${JSON.stringify(results)}`);
      }
      await expectText(a, 'language-goal', /^6 fällig · 0 neu$/, 'Tagespensum', TIMEOUT);
      await expectText(a, 'card-front-meaning', /^trinken$/, 'Erste fällige Karte');
      // Die Stimme des Browsers hört der Test mit, statt vorzulesen.
      await a.page.evaluate(() => {
        globalThis.__spoken = [];
        globalThis.speechSynthesis.speak = (utterance) =>
          globalThis.__spoken.push({
            text: utterance.text,
            lang: utterance.lang,
          });
      });
    });

    await step('Lückentext: „Quiero ＿＿＿ agua.“ mit „trinken“ als Hinweis; „beber“ zählt als Gut', async () => {
      await a.page.getByTestId('language-mode-cloze').click();
      await expectText(a, 'language-cloze', /^Quiero ＿＿＿ agua\.$/, 'Satz mit Lücke');
      await expectText(a, 'language-cloze-hint', /^trinken$/, 'Hinweis zur Lücke');
      await answer(a, 'beber', /^Richtig · zählt als Gut/);
      await expectText(a, 'language-xp', /^1 Bewertung heute · \+2 XP Languages$/, 'XP nach dem Lückentext');
    });

    await step('Hören: Die Stimme liest „comer“ auf Spanisch, das Wort steht nicht da; getippt zählt es als Gut', async () => {
      await a.page.getByTestId('language-mode-listening').click();
      await a.page.getByTestId('language-listen').waitFor({ timeout: 5_000 });
      if (await visible(a, 'card-front-word')) {
        throw new Error('Beim Hören darf das Wort nicht auf der Karte stehen');
      }
      await a.page.getByTestId('language-listen').click();
      await eventually(
        'Der Browser liest „comer“ auf Spanisch',
        async () => {
          const spoken = await a.page.evaluate(() => globalThis.__spoken);
          return spoken.length === 1 && spoken[0].text === 'comer' && spoken[0].lang === 'es';
        },
        5_000,
      );
      await answer(a, 'comer', /^Richtig · zählt als Gut/);
      await expectText(a, 'language-xp', /^2 Bewertungen heute · \+4 XP Languages$/, 'XP nach dem Hören');
    });

    await step('Multiple Choice: falsch bei „árbol“ stellt die Karte zurück; richtig bei „casa“ ist für heute erledigt, 1 LNG', async () => {
      await a.page.getByTestId('language-mode-choice').click();
      await expectText(a, 'card-front-word', /^árbol$/, 'Karte für Multiple Choice');
      const offered = await choices(a);
      if (offered.length !== 4 || !offered.includes('Baum') || offered.some((option) => !['trinken', 'essen', 'Baum', 'Haus', 'Hund', 'Katze'].includes(option))) {
        throw new Error(`Falsche Antworten zur Wahl: ${offered.join(', ')}`);
      }
      const before = await ring(a);
      await choose(
        a,
        offered.find((option) => option !== 'Baum'),
      );
      await expectText(a, 'language-verdict', /^Nicht ganz · die Karte kommt später noch einmal/, 'Urteil zur falschen Wahl');
      await pause(500);
      if ((await ring(a)) !== before) {
        throw new Error('Eine falsche Wahl darf nicht zählen');
      }
      await a.page.getByTestId('language-next').click();
      await expectText(a, 'card-front-word', /^casa$/, 'Nächste Karte nach dem Zurückstellen');
      await choose(a, 'Haus');
      await expectText(a, 'language-verdict', /^Richtig · für heute erledigt, der Plan bleibt/, 'Urteil zur richtigen Wahl');
      await eventually('A zählt das Wiedererkennen', async () => (await ring(a)) === before + 1, 5_000);
      await expectText(a, 'language-xp', /^2 Bewertungen heute · 1 wiedererkannt · \+5 XP Languages$/, 'XP nach Multiple Choice');
      await a.page.getByTestId('language-next').click();
    });

    await step('Zuordnen: „perro“ zu „Katze“ passt nicht; die richtigen Paare zählen je 1 LNG', async () => {
      await a.page.getByTestId('language-mode-matching').click();
      await a.page.getByTestId('language-matching').waitFor({ timeout: 5_000 });
      const words = await a.page.locator('[data-testid^="language-match-word-"]').allTextContents();
      const meanings = await a.page.locator('[data-testid^="language-match-meaning-"]').allTextContents();
      if ([...words].sort().join(',') !== 'gato,perro' || [...meanings].sort().join(',') !== 'Hund,Katze') {
        throw new Error(`Falsche Runde: ${words.join(', ')} / ${meanings.join(', ')}`);
      }
      const word = (value) =>
        a.page.locator('[data-testid^="language-match-word-"]', {
          hasText: new RegExp(`^${value}$`),
        });
      const meaning = (value) =>
        a.page.locator('[data-testid^="language-match-meaning-"]', {
          hasText: new RegExp(`^${value}$`),
        });
      const before = await ring(a);
      await word('perro').click();
      await meaning('Katze').click();
      await a.page.getByTestId('language-match-wrong').waitFor({ timeout: 5_000 });
      await pause(500);
      if ((await ring(a)) !== before) {
        throw new Error('Ein falsches Paar darf nicht zählen');
      }
      await word('perro').click();
      await meaning('Hund').click();
      await eventually('A zählt das erste Paar', async () => (await ring(a)) === before + 1, 5_000);
      await word('gato').click();
      await meaning('Katze').click();
      await expectText(a, 'language-message', /^Alle Paare verbunden\.$/, 'Meldung nach der Runde');
      await expectText(a, 'language-xp', /^2 Bewertungen heute · 3 wiedererkannt · \+7 XP Languages$/, 'XP nach dem Zuordnen');
      // Übrig ist nur die zurückgestellte Karte; für eine Runde fehlt eine zweite.
      await expectText(a, 'language-fallback', /^Zum Zuordnen fehlen zwei gelernte Karten/, 'Hinweis ohne Runde');
      await expectText(a, 'card-front-word', /^árbol$/, 'Zurückgestellte Karte');
    });

    await step('Die zurückgestellte Karte „árbol“ richtig gewählt: Tagesziel erreicht, die tägliche Quest hakt sich ab', async () => {
      await a.page.getByTestId('language-mode-choice').click();
      await choose(a, 'Baum');
      await expectText(a, 'language-message', /^Tagesziel erreicht\. Die tägliche Quest ist erledigt\.$/, 'Meldung zum Tagesziel');
      await a.page.getByTestId('language-next').click();
      await a.page.getByTestId('language-done').waitFor({ timeout: 5_000 });
      await expectText(a, 'language-done', /2 Bewertungen, 4 wiedererkannt heute\./, 'Rückblick auf den Tag');
      await expectText(a, 'language-goal', /^Tagesziel erreicht$/, 'Tagesziel');
      await expectText(a, 'language-ring-done', /^6$/, 'Ring');
    });

    await step('Beim Server: zwei Bewertungen per Lückentext und Hören, vier Wiedererkennen je Karte und Tag; B zeigt 18 XP', async () => {
      await eventually(
        'Der Server hat Bewertungen und Wiedererkennen',
        async () => {
          const { tables } = await api(a, 'GET', '/v1/account/export');
          const today = tables.review_logs.filter((review) => Date.parse(review.reviewed_at) > Date.now() - DAY);
          const methods = today.map((review) => `${review.method}:${review.rating}`).sort();
          const recognized = tables.events.filter((event) => event.type === 'language.card_recognized');
          const keys = recognized.map((event) => event.dedup_key);
          const expectedKeys = ['árbol forward', 'casa forward', 'perro forward', 'gato forward'].map(
            (key) => `language.card_recognized:${cards.get(key)}:${recognized[0]?.payload.day}`,
          );
          return (
            methods.join(',') === 'cloze:3,listening:3' &&
            recognized.length === 4 &&
            expectedKeys.every((key) => keys.includes(key)) &&
            recognized
              .map((event) => event.payload.method)
              .sort()
              .join(',') === 'matching,matching,multiple_choice,multiple_choice'
          );
        },
        TIMEOUT,
      );
      await b.page.getByTestId('detail-close').click();
      await eventually(
        'B zeigt die Quest für morgen',
        async () => {
          const line =
            (await row(b, 'Spanisch')
              .textContent({ timeout: 2_000 })
              .catch(() => '')) ?? '';
          return /Tagesziel erreicht/.test(line) && /morgen/.test(line);
        },
        TIMEOUT,
      );
      await b.page.getByTestId('tab-home').click();
      // 2 LNG je Bewertung, 1 je wiedererkannter Karte, 10 für die Quest ohne geplante Dauer.
      await eventually('B zeigt 18 XP Languages', async () => /· 18 XP$/.test((await text(b, 'home-xp-LNG')) ?? ''), TIMEOUT);
    });
  },
);

process.exit(passed ? 0 : 1);
