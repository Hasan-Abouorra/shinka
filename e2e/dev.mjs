#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 5, Teil 2 (ADR 0023): die Dev-Lens und die Fokus-Session.
 * Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Testkonto. Geprüft wird
 * über die echte App, PowerSync und die API:
 * - Die Schnellerfassung übernimmt den Branch; in der Lens kommen Schritte, ein Bug und PR-Link,
 *   Umgebung und Story Points hinzu, ohne Netz. Ein Schritt bringt 20 XP nur beim ersten Haken.
 * - Auf dem Smartphone sind Schritte, Bugs und Aktivität Tabs, auf dem Desktop Spalten; die Liste zeigt
 *   „x von y Schritten · n offener Bug“.
 * - Fokus: 25 Minuten mit Pause; die Session läuft weiter, während A eine andere Quest bearbeitet, und
 *   zählt beim Beenden die gelaufenen ganzen Minuten. Auf dem Desktop startet F eine Session.
 * - Eine wiederkehrende Dev-Quest beginnt nach dem erledigten Termin mit offenen Schritten; erneutes
 *   Abhaken bringt keine XP.
 * - „Fertig“ zählt die Story Points der Woche; die Aktivität zählt Schritte, Abschlüsse und Fokus.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/dev.mp4.
 */
import { TIMEOUT, eventually, pause, runScenario, showXpInMessages } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-dev`;
const DESKTOP = { width: 1280, height: 800 };
const TASK = 'feature/login-flow mergen';
const BRANCH = 'feature/login-flow';
const RECURRING = 'Changelog aktualisieren wöchentlich';
const RECURRING_TITLE = 'Changelog aktualisieren';
const BUG = 'Absturz bei leerem Passwort';
const PR = 'https://github.com/Hasan-Abouorra/shinka/pull/7';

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

async function fill(device, testId, value) {
  const input = device.page.getByTestId(testId);
  await input.fill('');
  // Inhalte dürfen in keinem Protokoll stehen; einzelne Ziffern stehen dort ohnehin überall.
  if (!/^\d+$/.test(value)) {
    for (const line of value.split('\n')) {
      device.typed.add(line);
    }
  }
  await input.pressSequentially(value, { delay: 15 });
}

async function capture(device, input) {
  device.typed.add(input);
  await device.page.getByTestId('capture-open').click({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-input').pressSequentially(input, { delay: 20 });
  await eventually(`${device.id} erkennt Entwicklung`, async () => (await text(device, 'capture-lens')) === 'Entwicklung', 5_000);
  await device.page.getByTestId('capture-submit').click();
  await device.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
  await device.page.getByTestId('capture-done').click();
}

async function open(device, title) {
  await device.page.getByTestId(`quest-open-${await questId(device, title)}`).click();
  await device.page.getByTestId('dev-lens').waitFor({ timeout: TIMEOUT });
}

async function addStep(device, title, expectedTotal) {
  await fill(device, 'dev-step-input', title);
  await device.page.getByTestId('dev-step-add').click();
  await expectText(device, 'dev-progress', new RegExp(`von ${expectedTotal} Schritten$`), `${expectedTotal} Schritte`);
}

async function checked(device, testId) {
  return (await device.page.getByTestId(testId).getAttribute('aria-checked', { timeout: 2_000 }).catch(() => null)) === 'true';
}

/** Sekunden auf der Fokus-Uhr, etwa 1499 für „24:59“. */
async function focusSeconds(device) {
  const clock = await text(device, 'focus-clock');
  const match = /^(\d+):(\d\d)$/.exec(clock ?? '');
  return match === null ? Number.NaN : Number(match[1]) * 60 + Number(match[2]);
}

async function xp(device, stat) {
  await device.page.getByTestId('tab-home').click();
  const value = await text(device, `home-xp-${stat}`);
  await device.page.getByTestId('tab-quests').click();
  return value;
}

/** Laufzeit der Fokus-Session auf A, wie der Test sie misst: ohne Pausen. */
const focus = { runningMs: 0, since: null };

const passed = await runScenario(
  {
    name: 'dev',
    title: 'Dev-Lens und Fokus-Session',
    intro: 'Gerät A ist ein Smartphone, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 11,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    await step('Beide melden sich an; A erfasst „feature/login-flow mergen“, die Lens zeigt den Branch und oben die Fokus-Aktion', async () => {
      await signInApp(a);
      await signInApp(b);
      // Bei „Dezent“ nennen Meldungen XP nur mit diesem Schalter (ADR 0036); dieser Test prüft „+20 XP Development“.
      await showXpInMessages(a);
      await capture(a, TASK);
      await open(a, TASK);
      await expectText(a, 'dev-meta-branch', new RegExp(`^${BRANCH}$`), 'Branch aus der Schnellerfassung');
      await expectText(a, 'dev-progress', /^Noch keine Schritte$/, 'Leere Quest');
      const panel = await a.page.getByTestId('focus-panel').boundingBox();
      const lens = await a.page.getByTestId('dev-lens').boundingBox();
      if (panel === null || lens === null || !(panel.y < lens.y)) {
        throw new Error('In der Dev-Lens steht die Fokus-Aktion über Schritten und Bugs');
      }
      if (!(await visible(a, 'dev-tab-steps')) || !(await visible(a, 'dev-tab-bugs'))) {
        throw new Error('Auf dem Smartphone sind Schritte, Bugs und Aktivität Tabs');
      }
    });

    await step('A legt drei Schritte an', async () => {
      await addStep(a, 'Formular bauen', 1);
      await addStep(a, 'Validierung ergänzen', 2);
      await addStep(a, 'Tests schreiben', 3);
      await expectText(a, 'dev-progress', /^0 von 3 Schritten$/, 'Fortschritt');
    });

    await step('Ohne Netz: A hakt Schritt 1 ab (+20 XP), nimmt den Haken zurück und setzt ihn wieder; XP gibt es nur einmal', async () => {
      await setOnline(a, false);
      await a.page.getByTestId('dev-step-0').click();
      await expectText(a, 'dev-message', /^\+20 XP Development$/, 'Erster Haken');
      await expectText(a, 'dev-progress', /^1 von 3 Schritten$/, 'Nach dem ersten Haken');
      await a.page.getByTestId('dev-step-0').click();
      await expectText(a, 'dev-message', /^Schritt wieder offen\.$/, 'Haken zurück');
      await expectText(a, 'dev-progress', /^0 von 3 Schritten$/, 'Nach dem Zurücknehmen');
      await a.page.getByTestId('dev-step-0').click();
      await expectText(a, 'dev-message', /^Schritt erledigt; seine XP gab es schon\.$/, 'Zweiter Haken');
      await expectText(a, 'dev-progress', /^1 von 3 Schritten$/, 'Nach dem zweiten Haken');
    });

    await step('Ohne Netz: A meldet einen Bug mit P1 und Schritten zum Nachstellen; ohne Titel sagt die Lens, was fehlt', async () => {
      await a.page.getByTestId('dev-tab-bugs').click();
      await a.page.getByTestId('dev-bug-report').click();
      await expectText(a, 'dev-bug-error', /^Beschreib den Bug in einer Zeile\.$/, 'Meldung ohne Titel');
      await fill(a, 'dev-bug-title', BUG);
      await a.page.getByTestId('dev-bug-severity-P1').click();
      await fill(a, 'dev-bug-repro', '1. Passwort leer lassen\n2. Anmelden tippen');
      await a.page.getByTestId('dev-bug-report').click();
      await expectText(a, 'dev-message', new RegExp(`^Bug gemeldet: ${BUG}$`), 'Rückmeldung');
      await expectText(a, 'dev-bug-0', new RegExp(`^P1${BUG}`), 'Gemeldeter Bug');
      await expectText(a, 'dev-bug-0-repro', /^1\. Passwort leer lassen\n?2\. Anmelden tippen$/, 'Schritte zum Nachstellen');
      await expectText(a, 'dev-tab-bugs', /^Bugs 1$/, 'Offene Bugs im Tab');
      if (await visible(a, 'dev-bug-error')) {
        throw new Error('Nach der Meldung steht kein Fehler mehr da');
      }
    });

    await step('Ohne Netz: A trägt PR-Link, Umgebung und Story Points ein; 150 Story Points lehnt die Lens ab', async () => {
      await a.page.getByTestId('dev-meta-edit').click();
      await fill(a, 'dev-meta-pr-input', PR);
      await a.page.getByTestId('dev-meta-env-preview').click();
      await fill(a, 'dev-meta-sp-input', '150');
      await a.page.getByTestId('dev-meta-save').click();
      await expectText(a, 'dev-meta-error', /^Story Points: eine ganze Zahl von 0 bis 100\.$/, 'Zu viele Story Points');
      await fill(a, 'dev-meta-sp-input', '5');
      await a.page.getByTestId('dev-meta-save').click();
      await expectText(a, 'dev-meta-pr', /^PR #7$/, 'PR-Link');
      await expectText(a, 'dev-meta-env', /^Vorschau$/, 'Umgebung');
      await expectText(a, 'dev-meta-sp', /^5 SP$/, 'Story Points');
      await expectText(a, 'dev-meta-branch', new RegExp(`^${BRANCH}$`), 'Branch bleibt');
    });

    await step('Wieder mit Netz: B zeigt „1 von 3 Schritten · 1 offener Bug“ und 20 XP; in den Details stehen Schritte und Bugs nebeneinander', async () => {
      await setOnline(a, true);
      await eventually('B zeigt den Fortschritt von A', async () => /Entwicklung · 1 von 3 Schritten · 1 offener Bug/.test(await row(b, TASK).textContent()));
      await eventually('B zeigt 20 XP Development', async () => /· 20 XP$/.test(await xp(b, 'DEV')));
      await open(b, TASK);
      await eventually('B zeigt die Angaben von A', async () => (await text(b, 'dev-meta-pr')) === 'PR #7' && (await text(b, 'dev-meta-sp')) === '5 SP');
      if (await visible(b, 'dev-tab-steps')) {
        throw new Error('Auf dem Desktop stehen Schritte und Bugs in Spalten, nicht in Tabs');
      }
      if (!(await visible(b, 'dev-steps')) || !(await visible(b, 'dev-bugs')) || !(await visible(b, 'dev-activity'))) {
        throw new Error('Auf dem Desktop sind Schritte, Bugs und Aktivität zugleich zu sehen');
      }
      if (!(await checked(b, 'dev-step-0')) || (await checked(b, 'dev-step-1'))) {
        throw new Error('B zeigt den Haken von A an Schritt 1, sonst keinen');
      }
      await expectText(b, 'dev-bug-0', new RegExp(`^P1${BUG}`), 'Bug auf B');
    });

    await step('A startet 25 Minuten Fokus und pausiert; in der Pause steht die Uhr, danach läuft sie weiter', async () => {
      await a.page.getByTestId('focus-start-25').click();
      focus.since = Date.now();
      await expectText(a, 'focus-state', /^25 Minuten Fokus$/, 'Laufende Session');
      const start = await focusSeconds(a);
      if (!(start >= 1495 && start <= 1500)) {
        throw new Error(`Die Uhr beginnt bei 25:00, zeigt ${start} s`);
      }
      await pause(2_500);
      if (!((await focusSeconds(a)) < start)) {
        throw new Error('Die Fokus-Uhr läuft nicht herunter');
      }
      await a.page.getByTestId('focus-toggle').click();
      focus.runningMs += Date.now() - focus.since;
      focus.since = null;
      await expectText(a, 'focus-state', /^Pausiert$/, 'Pause');
      const paused = await focusSeconds(a);
      await pause(2_500);
      if ((await focusSeconds(a)) !== paused) {
        throw new Error('In der Pause steht die Fokus-Uhr');
      }
      await a.page.getByTestId('focus-toggle').click();
      focus.since = Date.now();
      await expectText(a, 'focus-state', /^25 Minuten Fokus$/, 'Weiter');
    });

    await step('B startet mit F eine Session an der gewählten Quest; ein zweites F startet keine weitere; nach Sekunden beendet hält B nichts fest', async () => {
      await b.page.getByTestId('details-pane').click({ position: { x: 5, y: 5 } });
      await b.page.keyboard.press('f');
      await expectText(b, 'quest-toast', new RegExp(`^Fokus gestartet: 25 Min\\. für ${TASK}$`), 'Taste F');
      await b.page.getByTestId('focus-clock').waitFor({ timeout: 2_000 });
      await b.page.keyboard.press('f');
      await expectText(b, 'quest-toast', new RegExp(`^Fokus läuft schon bei „${TASK}“\\.$`), 'Zweites F');
      await b.page.getByTestId('focus-end').click();
      await expectText(b, 'focus-finished', /^Beendet nach weniger als einer Minute; nichts festgehalten\.$/, 'Kurze Session');
      if (await visible(b, 'focus-today')) {
        throw new Error('Unter einer Minute zählt nichts');
      }
    });

    await step('Während der Fokus läuft: A erfasst „Changelog aktualisieren wöchentlich“, hakt beide Schritte ab und erledigt den Termin; die Haken beginnen wieder offen', async () => {
      await a.page.getByTestId('detail-back').click();
      await capture(a, RECURRING);
      await eventually('A zeigt die wiederkehrende Quest', async () => /Entwicklung · wöchentlich/.test(await row(a, RECURRING_TITLE).textContent()));
      await open(a, RECURRING_TITLE);
      await expectText(a, 'focus-busy', new RegExp(`^Fokus läuft gerade bei „${TASK}“\\.$`), 'Eine Session zur Zeit');
      await addStep(a, 'Einträge sammeln', 1);
      await addStep(a, 'Version setzen', 2);
      await a.page.getByTestId('dev-step-0').click();
      await expectText(a, 'dev-message', /^\+20 XP Development$/, 'Erster Schritt');
      await a.page.getByTestId('dev-step-1').click();
      await expectText(a, 'dev-progress', /^2 von 2 Schritten$/, 'Beide Schritte');
      await a.page.getByTestId('detail-complete').click();
      await expectText(a, 'detail-message', /^Erledigt\. Nächster Termin /, 'Termin erledigt');
      await expectText(a, 'dev-progress', /^0 von 2 Schritten$/, 'Nächster Termin beginnt offen');
      await a.page.getByTestId('dev-step-0').click();
      await expectText(a, 'dev-message', /^Schritt erledigt; seine XP gab es schon\.$/, 'Erneuter Haken');
      await expectText(a, 'dev-progress', /^1 von 2 Schritten$/, 'Nach dem erneuten Haken');
    });

    await step('A kehrt zur ersten Quest zurück: Die Uhr läuft noch; nach über einer Minute Laufzeit beendet A und hält 1 Minute fest', async () => {
      await a.page.getByTestId('detail-back').click();
      await open(a, TASK);
      await expectText(a, 'focus-state', /^25 Minuten Fokus$/, 'Session läuft weiter');
      const left = await focusSeconds(a);
      const expected = 1500 - (focus.runningMs + (Date.now() - focus.since)) / 1000;
      if (!(Math.abs(left - expected) <= 3)) {
        throw new Error(`Die Uhr läuft seit dem Start ohne die Pause weiter: erwartet etwa ${Math.round(expected)} s, zeigt ${left} s`);
      }
      // Gezählt werden nur ganze Minuten, Pausen nicht: Beenden nach 62 Sekunden Laufzeit hält 1 fest.
      const wait = 62_000 - (focus.runningMs + (Date.now() - focus.since));
      if (wait > 0) {
        await pause(wait);
      }
      await a.page.getByTestId('focus-end').click();
      await expectText(a, 'focus-finished', /^Beendet nach 1 Min\.; festgehalten\.$/, 'Früh beendet');
      await expectText(a, 'focus-today', /^Heute im Fokus: 1 Min\.$/, 'Heute im Fokus auf A');
      await a.page.getByTestId('focus-start-25').waitFor({ timeout: 2_000 });
      await eventually('B zeigt die Minute von A', async () => (await text(b, 'focus-today')) === 'Heute im Fokus: 1 Min.');
    });

    await step('B schiebt die Quest auf Fertig: diese Woche 5 Story Points, 80 XP Development und 6 Aktivitäten heute', async () => {
      await b.page.getByTestId('detail-stage-done').click();
      await expectText(b, 'detail-message', /^Erledigt\.$/, 'Fertig');
      await expectText(b, 'dev-week-sp', /^Diese Woche erledigt: 5 Story Points$/, 'Story Points der Woche');
      // 20 je erstem Haken (1 + 2 Schritte), 10 je erledigter Quest (Changelog-Termin, Login-Flow).
      await eventually('B zeigt 80 XP Development', async () => /· 80 XP$/.test(await xp(b, 'DEV')));
      // Die Heatmap gilt für alle Dev-Quests: drei Schritte, zwei Abschlüsse und die Fokus-Session von A;
      // die kurze Session von B zählt nicht.
      await open(b, RECURRING_TITLE);
      await eventually('B zählt 6 Aktivitäten', async () => (await text(b, 'dev-activity-total')) === '6 Aktivitäten in 16 Wochen, heute 6');
      await expectText(b, 'dev-week-sp', /^Diese Woche erledigt: 5 Story Points$/, 'Story Points auch bei der anderen Dev-Quest');
      await a.page.getByTestId('detail-back').click();
      await eventually('A zeigt den erneuten Haken in der Liste', async () => /Entwicklung · wöchentlich · 1 von 2 Schritten/.test(await row(a, RECURRING_TITLE).textContent()));
    });
  },
);

process.exit(passed ? 0 : 1);
