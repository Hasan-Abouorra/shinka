#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 5, Teil 1 (ADR 0022): die Fitness-Lens mit Pausentimer ohne
 * Netz. Gerät A ist ein Smartphone im Studio, Gerät B ein Desktop-Browser, beide mit demselben
 * Testkonto. Geprüft wird über die echte App, PowerSync und die API:
 * - Die Schnellerfassung legt eine Übung im Plan an; in der Lens kommen Übungen hinzu und ändern sich.
 * - Ohne Netz: Sätze abschließen, Stepper, Pause mit „+15 s“ und „Weiter“, eine Pause läuft bis „Pause
 *   vorbei“ herunter; nach dem letzten geplanten Satz erscheint „Training abschließen“.
 * - Wieder mit Netz kommen Sätze und XP (5 FIT je Satz) auf B an. Die Meldung zum Satz nennt bei „Dezent“, dem
 *   Standard, keine XP (ADR 0036); die XP zählen trotzdem.
 * - „Training abschließen“ hakt das wiederkehrende Training ab; die nächste Einheit beginnt leer und
 *   zeigt „Letztes Mal“ und das Volumen der letzten Einheit.
 * - Eine neue Bestleistung meldet die Lens vor und nach dem Satz; B zeigt sie in der geteilten Ansicht.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/fitness.mp4.
 */
import { TIMEOUT, eventually, pause, runScenario } from './harness.mjs';

const ACCOUNT = `e2e-${Date.now().toString(36)}-fitness`;
const DESKTOP = { width: 1280, height: 800 };
const TRAINING = 'Bankdrücken 3x8 mit 80 kg täglich';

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

/**
 * Wartet, bis ein Text passt. Die Lens zeichnet nach dem Schreiben neu, sobald die Abfrage antwortet;
 * auf einem langsamen Rechner kann das nach einer Meldung derselben Aktion geschehen.
 */
async function expectText(device, testId, pattern, what) {
  let last = null;
  const deadline = Date.now() + 5_000;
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

/** Sekunden auf der Pausenuhr, etwa 75 für „1:15“. */
async function restSeconds(device) {
  const clock = await text(device, 'rest-clock');
  const match = /^(\d+):(\d\d)$/.exec(clock ?? '');
  return match === null ? Number.NaN : Number(match[1]) * 60 + Number(match[2]);
}

async function fill(device, testId, value) {
  const input = device.page.getByTestId(testId);
  await input.fill('');
  // Namen dürfen in keinem Protokoll stehen; einzelne Ziffern wie „6“ stehen dort ohnehin überall.
  if (!/^\d+$/.test(value)) {
    device.typed.add(value);
  }
  await input.pressSequentially(value, { delay: 20 });
}

/** Satz abschließen und warten, bis die Lens ihn zählt. */
async function logSet(device, expectedDone) {
  await device.page.getByTestId('fitness-log').click();
  await eventually(`${device.id} zählt ${expectedDone} Sätze`, async () => (await text(device, 'fitness-sets'))?.startsWith(`${expectedDone} von`), 5_000);
}

const passed = await runScenario(
  {
    name: 'fitness',
    title: 'Fitness-Lens mit Pausentimer ohne Netz',
    intro: 'Gerät A ist ein Smartphone im Studio, Gerät B ein Desktop-Browser, beide mit demselben Konto',
    steps: 9,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step, setOnline }) => {
    await step('Beide melden sich an; A erfasst „Bankdrücken 3x8 mit 80 kg täglich“ als Training mit einer Übung', async () => {
      await signInApp(a);
      await signInApp(b);
      a.typed.add(TRAINING);
      await a.page.getByTestId('capture-open').click({ timeout: TIMEOUT });
      await a.page.getByTestId('capture-input').pressSequentially(TRAINING, { delay: 25 });
      await eventually('A erkennt Fitness', async () => (await text(a, 'capture-lens')) === 'Fitness', 5_000);
      await a.page.getByTestId('capture-submit').click();
      await a.page.getByTestId('capture-created').waitFor({ timeout: TIMEOUT });
      await expectText(a, 'capture-created', /Dazu die Übung Bankdrücken im Trainingsplan/, 'Bestätigung der Schnellerfassung');
      await a.page.getByTestId('capture-done').click();
      await eventually('A zeigt den Fortschritt der Einheit', async () => /Fitness · täglich · 0 von 3 Sätzen/.test(await row(a, 'Bankdrücken').textContent()));
    });

    await step('A öffnet die Lens, legt Klimmzüge an und setzt die Pause beim Bankdrücken auf 6 Sekunden', async () => {
      await a.page.getByTestId(`quest-open-${await questId(a, 'Bankdrücken')}`).click();
      await a.page.getByTestId('fitness-lens').waitFor({ timeout: TIMEOUT });
      await expectText(a, 'fitness-current-name', /^Bankdrücken$/, 'Aktueller Satz');
      await expectText(a, 'fitness-current-number', /^Satz 1 von 3$/, 'Nummer des Satzes');
      await expectText(a, 'fitness-weight', /^80 kg$/, 'Gewicht aus dem Plan');
      if (await visible(a, 'fitness-current-last')) {
        throw new Error('Beim ersten Training gibt es kein „Letztes Mal“');
      }
      await a.page.getByTestId('fitness-add').click();
      await fill(a, 'fitness-form-name', 'Klimmzüge');
      await fill(a, 'fitness-form-sets', '2');
      await fill(a, 'fitness-form-reps', '8');
      await fill(a, 'fitness-form-rest', '5');
      await a.page.getByTestId('fitness-form-save').click();
      await eventually('A zeigt die Klimmzüge im Plan', async () => /Klimmzüge2 × 8, Körpergewicht · Pause 0:05/.test(await text(a, 'fitness-exercise-1')));
      await a.page.getByTestId('fitness-exercise-0-edit').click();
      await fill(a, 'fitness-form-rest', '6');
      await a.page.getByTestId('fitness-form-save').click();
      await eventually('A zeigt die neue Pause', async () => /Pause 0:06/.test(await text(a, 'fitness-exercise-0')));
      await expectText(a, 'fitness-sets', /^0 von 5$/, 'Geplante Sätze');
    });

    await step('Ohne Netz: A erhöht auf 82,5 kg, schließt Satz 1 ab, verlängert die Pause um 15 s und geht weiter', async () => {
      await setOnline(a, false);
      await a.page.getByTestId('fitness-weight-up').click();
      await expectText(a, 'fitness-weight', /^82,5 kg$/, 'Gewicht nach dem Stepper');
      await logSet(a, 1);
      // Bei „Dezent“ ohne „XP in Meldungen“ nennt die Meldung keine XP (ADR 0036); dass sie zählen, prüft „Wieder mit Netz“.
      await expectText(a, 'fitness-message', /^Satz erledigt\.$/, 'Rückmeldung zum Satz ohne XP');
      await a.page.getByTestId('rest-bar').waitFor({ timeout: 2_000 });
      await expectText(a, 'rest-next', /^Pause, danach Bankdrücken, Satz 2$/, 'Was nach der Pause kommt');
      const before = await restSeconds(a);
      if (!(before >= 1 && before <= 6)) {
        throw new Error(`Pause sollte bei höchstens 0:06 beginnen, zeigt ${before} s`);
      }
      await a.page.getByTestId('rest-extend').click();
      await eventually('A verlängert die Pause', async () => (await restSeconds(a)) >= 15, 2_000);
      await a.page.getByTestId('rest-skip').click();
      await eventually('A beendet die Pause', async () => !(await visible(a, 'rest-bar')), 2_000);
      await expectText(a, 'fitness-volume', /^660 kg$/, 'Volumen nach einem Satz');
      await expectText(a, 'fitness-weight', /^82,5 kg$/, 'Satz 2 übernimmt das Gewicht von Satz 1');
    });

    await step('Ohne Netz: Nach Satz 2 läuft die Pause von selbst herunter bis „Pause vorbei“', async () => {
      await logSet(a, 2);
      await a.page.getByTestId('rest-bar').waitFor({ timeout: 2_000 });
      const start = await restSeconds(a);
      await pause(2_500);
      const later = await restSeconds(a);
      if (!(later < start)) {
        throw new Error(`Die Pause läuft nicht herunter: erst ${start} s, dann ${later} s`);
      }
      await a.page.getByTestId('rest-ended').waitFor({ timeout: 8_000 });
      await expectText(a, 'rest-ended', /Pause vorbei.*Weiter mit Bankdrücken, Satz 3/, 'Ende der Pause');
    });

    await step('Ohne Netz: Satz 3 und zwei Sätze Klimmzüge; nach dem letzten erscheint „Training abschließen“', async () => {
      await logSet(a, 3);
      await expectText(a, 'rest-next', /danach Klimmzüge, Satz 1/, 'Nächste Übung');
      await a.page.getByTestId('rest-skip').click();
      await expectText(a, 'fitness-current-name', /^Klimmzüge$/, 'Aktuelle Übung');
      await expectText(a, 'fitness-weight', /^Körpergewicht$/, 'Körpergewicht');
      await a.page.getByTestId('fitness-reps-up').click();
      await a.page.getByTestId('fitness-reps-up').click();
      await logSet(a, 4);
      await a.page.getByTestId('rest-skip').click();
      await logSet(a, 5);
      await a.page.getByTestId('fitness-summary').waitFor({ timeout: 2_000 });
      await expectText(a, 'fitness-summary', /Alle Sätze geschafft.*5 Sätze, 1\.980 kg Volumen in \d+:\d\d/, 'Zusammenfassung');
      if (await visible(a, 'rest-bar')) {
        throw new Error('Nach dem letzten geplanten Satz darf keine Pause mehr laufen');
      }
      if (await visible(a, 'fitness-current')) {
        throw new Error('Nach dem letzten geplanten Satz gibt es keinen aktuellen Satz mehr');
      }
    });

    await step('Wieder mit Netz: B zeigt 5 von 5 Sätzen und 25 XP Fitness aus den Ereignissen von A', async () => {
      await setOnline(a, true);
      await eventually('B zeigt den Fortschritt von A', async () => /5 von 5 Sätzen/.test(await row(b, 'Bankdrücken').textContent()));
      await b.page.getByTestId('tab-home').click();
      await eventually('B zeigt 25 XP Fitness', async () => /· 25 XP$/.test(await text(b, 'home-xp-FIT')));
      await b.page.getByTestId('tab-quests').click();
    });

    await step('A schließt das Training ab: Die nächste Einheit beginnt leer und zeigt „Letztes Mal“', async () => {
      await a.page.getByTestId('fitness-finish').click();
      await eventually('A meldet den nächsten Termin', async () => /Training abgeschlossen\. Nächster Termin morgen\./.test(await text(a, 'fitness-message')));
      await expectText(a, 'fitness-sets', /^0 von 5$/, 'Neue Einheit');
      await expectText(a, 'fitness-current-number', /^Satz 1 von 3$/, 'Erster Satz der neuen Einheit');
      await expectText(a, 'fitness-current-last', /^Letztes Mal: 82,5 kg × 8$/, 'Letztes Mal');
      await expectText(a, 'fitness-weight', /^80 kg$/, 'Gewicht aus dem Plan');
      await expectText(a, 'fitness-compare', /^0 % der letzten Einheit$/, 'Vergleich');
      await expectText(a, 'fitness-compare-last', /^Letzte Einheit 1\.980 kg$/, 'Volumen der letzten Einheit');
      await b.page.getByTestId('tab-home').click();
      // 25 XP aus den Sätzen, 10 XP Basis für das Training ohne geplante Dauer.
      await eventually('B zeigt die XP für das Training', async () => /· 35 XP$/.test(await text(b, 'home-xp-FIT')));
      await b.page.getByTestId('tab-quests').click();
      await eventually('B zeigt die neue, leere Einheit', async () => /0 von 5 Sätzen/.test(await row(b, 'Bankdrücken').textContent()));
    });

    await step('A plant 85 kg: Die Lens kündigt eine Bestleistung an und meldet sie nach dem Satz', async () => {
      await a.page.getByTestId('fitness-weight-up').click();
      await expectText(a, 'fitness-weight', /^82,5 kg$/, 'Gewicht nach einem Schritt');
      if (await visible(a, 'fitness-record-hint')) {
        throw new Error('82,5 kg × 8 ist gleich der Bestleistung, nicht besser');
      }
      await a.page.getByTestId('fitness-weight-up').click();
      await a.page.getByTestId('fitness-weight-up').click();
      await a.page.getByTestId('fitness-weight-down').click();
      await expectText(a, 'fitness-weight', /^85 kg$/, 'Gewicht nach zwei Schritten hinauf, einem hinunter');
      await a.page.getByTestId('fitness-record-hint').waitFor({ timeout: 2_000 });
      await logSet(a, 1);
      await expectText(a, 'fitness-message', /^Neue Bestleistung: 85 kg × 8$/, 'Meldung der Bestleistung');
      await a.page.getByTestId('rest-skip').click();
    });

    await step('B öffnet das Training in der geteilten Ansicht und zeigt Satz und Bestleistung von A', async () => {
      await b.page.getByTestId(`quest-open-${await questId(b, 'Bankdrücken')}`).click();
      await b.page.getByTestId('fitness-lens').waitFor({ timeout: TIMEOUT });
      await eventually('B zeigt den Satz von A', async () => (await text(b, 'fitness-exercise-0-count')) === '1/3');
      await expectText(b, 'fitness-exercise-0-best', /^Bestleistung 85 kg × 8$/, 'Bestleistung auf B');
      await expectText(b, 'fitness-current-number', /^Satz 2 von 3$/, 'Nächster Satz auf B');
      if (await visible(b, 'fitness-awake')) {
        throw new Error('Auf dem Desktop hält die Lens den Bildschirm nicht an');
      }
    });
  },
);

process.exit(passed ? 0 : 1);
