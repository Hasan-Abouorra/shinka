#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test für Roadmap-Schritt 11 (ADR 0042): Barrierefreiheit im Browser. axe-core prüft jeden Screen nach
 * den Regeln von WCAG 2.0, 2.1 und 2.2 für die Stufen A und AA, auf einem Smartphone (Gerät A) und einem Desktop
 * (Gerät B), in den Welten Yoru, Asa und Sumi. Jede Verletzung lässt den Schritt scheitern; die Meldung nennt Screen,
 * Regel und Elemente.
 * - Selbstprobe: Bevor es die App prüft, muss axe einen eingebauten Verstoß melden.
 * - Ein neues Konto: Anmeldung, Karte „Willkommen“, leere Screens, die fünf Schritte des Kaltstarts und das Formular
 *   der Sprache.
 * - Ein Konto mit Daten wie von einem dritten Gerät: Kampagnen mit Ziel und Mission, Wissens-, Dev-, Fitness- und
 *   Sprach-Quests, Ereignisse; „Voll“ mit Titel und Lichtmotiv.
 * - Alle Screens auf beiden Geräten in Yoru, dann in Asa und in Sumi; auf dem Desktop dazu die Befehlspalette.
 * Den Rahmen samt Umgebungsvariablen beschreibt harness.mjs; das Video liegt standardmäßig unter
 * e2e/out/accessibility.mp4.
 */
import { createRequire } from 'node:module';
import { addDays, exploreSeed, upload, uuidV7 } from './explore-seed.mjs';
import { APP_URL, TIMEOUT, api, eventually, pause, runScenario } from './harness.mjs';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');
/** WCAG 2.0, 2.1 und 2.2, jeweils A und AA (ADR 0042, Punkt 1). */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const RUN = Date.now().toString(36);
const FRESH = `e2e-${RUN}-barrierefrei-neu`;
const ACCOUNT = `e2e-${RUN}-barrierefrei`;
const DESKTOP = { width: 1280, height: 800 };
const BENCH = '100 kg Bankdrücken';
const SITE = 'Website-Relaunch';
const MISSION = 'Startseite';
const ROOTS = { home: 'home', quests: 'view-list', progress: 'progress', explore: 'explore', profile: 'profile' };

/** Lädt axe-core in die Seite, falls es fehlt, und gibt die Verstöße zurück; `context` ist ein CSS-Selektor. */
async function axeRun(page, context = null) {
  if (!(await page.evaluate(() => 'axe' in globalThis))) {
    await page.addScriptTag({ path: AXE });
  }
  return page.evaluate(
    async ({ tags, context }) => {
      const result = await globalThis.axe.run(context ?? globalThis.document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
      // Die Klassen von React Native Web sagen nichts; die Meldung nennt deshalb die nächste Test-ID und den Anfang
      // des Elements ohne Klassen und Stile.
      const describe = (node) => {
        const element = globalThis.document.querySelector(node.target.join(' '));
        const testId = element?.closest('[data-testid]')?.getAttribute('data-testid') ?? 'ohne Test-ID';
        const html = (node.html ?? '').replace(/ (class|style)="[^"]*"/g, '').slice(0, 140);
        const why = (node.failureSummary ?? '').split('\n').slice(1).join(' ').replace(/\s+/g, ' ').trim().slice(0, 160);
        return `${testId}: ${html}${why === '' ? '' : ` (${why})`}`;
      };
      return result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        targets: violation.nodes.map(describe),
      }));
    },
    { tags: TAGS, context },
  );
}

/** Prüft den aktuellen Screen und sammelt die Verstöße; der Schritt prüft am Ende, dass keiner da ist. */
async function audit(device, screen, findings) {
  await pause(500);
  const violations = await axeRun(device.page);
  console.log(`  ${device.id.toUpperCase()} ${screen}: ${violations.length === 0 ? 'ohne Verstoß' : violations.map((v) => `${v.id} (${v.targets.length})`).join(', ')}`);
  for (const violation of violations) {
    for (const target of violation.targets) {
      console.log(`    ${violation.id}: ${target}`);
    }
  }
  for (const violation of violations) {
    findings.push({ screen: `${device.id.toUpperCase()} ${screen}`, ...violation });
  }
}

function expectClean(findings, what) {
  if (findings.length === 0) {
    return;
  }
  const lines = findings.map((f) => `${f.screen}: ${f.id} [${f.impact}] ${f.help}: ${f.targets.slice(0, 3).join(' | ')}`);
  throw new Error(`${what}: ${findings.length} Verstöße. ${lines.join('; ')}`);
}

const shown = (device, testId) => device.page.locator(`[data-testid="${testId}"] >> visible=true`).first();
const isShown = async (device, testId) => (await shown(device, testId).count().catch(() => 0)) > 0;

async function click(device, testId) {
  await shown(device, testId).click({ timeout: TIMEOUT });
}

async function signInApp(device, account) {
  await device.page.getByTestId('login-name').pressSequentially(account, { delay: 20 });
  await device.page.getByTestId('login-submit').click();
  await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
}

/**
 * Zurück bis zu den Tabs, etwa aus einer Lens oder den Details auf dem Smartphone. Nach dem Neuladen für eine Welt
 * kann der Verlauf des Browsers noch Screens von vorher enthalten; dann öffnet der Test die Startseite der App.
 */
async function backToTabs(device) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await isShown(device, 'tab-home')) {
      return;
    }
    await device.page.goBack();
    await pause(800);
  }
  if (!(await isShown(device, 'tab-home'))) {
    await device.page.goto(new URL('/', APP_URL).href);
    await device.page.getByTestId('tab-home').waitFor({ timeout: TIMEOUT });
  }
}

async function openTab(device, tab) {
  await backToTabs(device);
  await click(device, `tab-${tab}`);
  await shown(device, ROOTS[tab]).waitFor({ timeout: TIMEOUT });
}

async function questId(device, title) {
  const row = device.page.locator('[data-testid^="quest-row-"] >> visible=true', { hasText: title }).first();
  return (await row.getAttribute('data-testid', { timeout: TIMEOUT })).replace('quest-row-', '');
}

/** Tippt eine Wahl an, bis sie als gewählt gilt. */
async function choose(device, testId, attribute) {
  await eventually(`${device.id}: ${testId} gewählt`, async () => {
    if ((await shown(device, testId).getAttribute(attribute)) !== 'true') {
      await click(device, testId);
      await pause(800);
    }
    return (await shown(device, testId).getAttribute(attribute)) === 'true';
  });
}

function todayOf(device) {
  return device.page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  });
}

/**
 * Kampagnen aus der Vorwoche: „Website-Relaunch“ abgeschlossen mit Mission, „100 kg Bankdrücken“ aktiv mit Ziel. Dazu
 * „Klimmzüge“, seit gestern überfällig: Ist ihre Lens offen, steht der Termin in Warnfarbe auf der gewählten Zeile der
 * Liste. Diesen Zustand gab es sonst nur, wenn der Test über Mitternacht lief (Bestandsaufnahme, Abschnitt 45).
 */
function campaignSeed(today, deviceId) {
  let counter = 0;
  const now = Date.now();
  const lww = (table, data, id = uuidV7(now + counter + 1)) => {
    counter += 1;
    const stamp = `${String(now).padStart(15, '0')}-${String(90_000 + counter).padStart(5, '0')}-${deviceId}`;
    return { op: 'PUT', table, id, data: { ...data, field_versions: { '*': stamp } } };
  };
  const daysAgo = (days) => uuidV7(Date.parse(`${addDays(today, -days)}T09:00:00.000Z`));
  const site = lww('campaigns', { title: SITE, stat: 'DEV', status: 'done' }, daysAgo(10));
  const bench = lww('campaigns', { title: BENCH, stat: 'FIT', goal: { v: 1, kind: 'weight', exercise: 'Bankdrücken', start: 60, target: 100 } }, daysAgo(9));
  const mission = lww('missions', { campaign_id: site.id, title: MISSION, status: 'active' });
  const quest = lww('quests', { title: 'Navigation entwerfen', lens: 'general', status: 'open', priority: 1, tags: [], payload: { v: 1 }, payload_version: 1, mission_id: mission.id, due_on: today });
  const overdue = lww('quests', { title: 'Klimmzüge', lens: 'fitness', status: 'open', priority: 2, tags: [], payload: { v: 1 }, payload_version: 1, due_on: addDays(today, -1) });
  return [site, bench, mission, quest, overdue];
}

/** Öffnet eine Lens über ihre Quest, prüft sie und ihre Reiter und geht zurück. */
async function auditLens(device, title, lens, findings, world, note) {
  await openTab(device, 'quests');
  await click(device, 'view-list');
  await click(device, `quest-open-${await questId(device, title)}`);
  await shown(device, `${lens}-lens`).waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, ${lens}-Lens${note ? ` (${note})` : ''}`, findings);
  const tabs = { dev: ['steps', 'bugs', 'activity'], knowledge: ['insights', 'sources', 'timeline'] }[lens] ?? [];
  for (const tab of tabs) {
    if (await isShown(device, `${lens}-tab-${tab}`)) {
      await click(device, `${lens}-tab-${tab}`);
      await audit(device, `${world}, ${lens}-Lens, Reiter ${tab}`, findings);
    }
  }
  if (lens === 'language' && (await isShown(device, 'language-card'))) {
    await click(device, 'language-card');
    await audit(device, `${world}, Karteikarte umgedreht`, findings);
  }
  await backToTabs(device);
}

/** Alle Screens eines Geräts in der aktuellen Welt. */
async function tour(device, world, findings) {
  const desktop = await isShown(device, 'sidebar');
  await openTab(device, 'home');
  await audit(device, `${world}, Home`, findings);

  await openTab(device, 'quests');
  await click(device, 'view-list');
  await audit(device, `${world}, Quests`, findings);

  // Schnellerfassung auf dem Smartphone, Befehlspalette auf dem Desktop, jeweils mit erkanntem Satz.
  await click(device, desktop ? 'sidebar-create' : 'capture-open');
  const input = desktop ? 'palette-input' : 'capture-input';
  await shown(device, input).waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, ${desktop ? 'Befehlspalette' : 'Schnellerfassung'}`, findings);
  await shown(device, input).pressSequentially('Rudern 3x10 jeden Mittwoch', { delay: 10 });
  await pause(600);
  await audit(device, `${world}, ${desktop ? 'Befehlspalette' : 'Schnellerfassung'} mit erkanntem Satz`, findings);
  if (desktop) {
    await device.page.keyboard.press('Escape');
  } else {
    await click(device, 'capture-close');
  }
  await backToTabs(device);

  await openTab(device, 'quests');
  await click(device, 'view-list');
  await click(device, `quest-row-${await questId(device, 'Zimmer aufräumen')}`);
  await shown(device, 'detail-title').waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, Details`, findings);
  if (desktop) {
    await device.page.keyboard.press('Escape');
    await pause(400);
  } else {
    await backToTabs(device);
  }

  await openTab(device, 'quests');
  await click(device, 'view-board');
  await shown(device, 'board-column-open').waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, Board`, findings);
  await click(device, 'view-list');

  await device.page.locator('[data-testid^="campaign-card-"] >> visible=true', { hasText: SITE }).first().click({ timeout: TIMEOUT });
  await shown(device, 'campaign-title').waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, Kampagne`, findings);
  await device.page.locator('[data-testid^="mission-row-"] >> visible=true', { hasText: MISSION }).first().click({ timeout: TIMEOUT });
  await shown(device, 'mission-title').waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, Mission`, findings);
  await backToTabs(device);

  await openTab(device, 'quests');
  await click(device, 'campaign-new');
  await shown(device, 'campaign-form-title').waitFor({ timeout: TIMEOUT });
  await audit(device, `${world}, Neue Kampagne`, findings);
  await click(device, 'campaign-form-close');
  await backToTabs(device);

  await auditLens(device, 'Bankdrücken', 'fitness', findings, world);
  await auditLens(device, 'Klimmzüge', 'fitness', findings, world, 'überfällige Quest gewählt');
  await auditLens(device, 'Sync-Engine bauen', 'dev', findings, world);
  await auditLens(device, 'Weimarer Republik verstehen', 'knowledge', findings, world);
  await auditLens(device, 'Spanisch', 'language', findings, world);

  for (const tab of ['progress', 'explore', 'profile']) {
    await openTab(device, tab);
    await audit(device, `${world}, ${tab[0].toUpperCase()}${tab.slice(1)}`, findings);
  }
}

/** Hintergrund von Home je Welt, wie der Browser ihn meldet. */
const BACKGROUNDS = { yoru: 'rgb(12, 20, 48)', asa: 'rgb(243, 245, 250)', sumi: 'rgb(255, 255, 255)' };

async function homeBackground(device) {
  return device.page.evaluate(() => {
    const home = globalThis.document.querySelector('[data-testid="home"]');
    return home === null ? null : globalThis.getComputedStyle(home).backgroundColor;
  });
}

/**
 * A wählt die Welt im Profil; im Browser lädt die App dann neu (ADR 0030). B lädt neu, sobald der Server die Welt hat.
 * Danach zeigen beide Home in der neuen Welt.
 */
async function switchWorld(a, b, world) {
  await openTab(a, 'profile');
  await click(a, `profile-world-${world}`);
  await eventually(`Der Server hat die Welt ${world}`, async () => (await api(a, 'GET', '/v1/account/export')).tables.profiles[0]?.world === world);
  for (const device of [a, b]) {
    await eventually(`${device.id}: Home in ${world}`, async () => {
      if ((await homeBackground(device)) === BACKGROUNDS[world]) {
        return true;
      }
      await device.page.reload();
      await device.page.getByTestId('tab-quests').waitFor({ timeout: TIMEOUT });
      await openTab(device, 'home');
      await pause(500);
      return (await homeBackground(device)) === BACKGROUNDS[world];
    }, 60_000);
  }
}

const passed = await runScenario(
  {
    name: 'accessibility',
    title: 'Barrierefreiheit nach WCAG 2.2 AA',
    intro: 'axe-core prüft jeden Screen auf einem Smartphone (A) und einem Desktop (B), in drei Welten',
    steps: 6,
    path: '/',
    viewports: { b: DESKTOP },
  },
  async ({ a, b, step }) => {
    await step('Selbstprobe: axe meldet einen eingebauten Verstoß; Anmeldung, Karte „Willkommen“ und leere Screens eines neuen Kontos ohne Verstoß', async () => {
      await a.page.getByTestId('login-name').waitFor({ timeout: TIMEOUT });
      await a.page.evaluate(() => {
        const probe = globalThis.document.createElement('div');
        probe.id = 'axe-selbstprobe';
        // Sichtbar über der App: axe vergleicht nur Text, der auf dem Bildschirm steht.
        probe.style.cssText = 'position:fixed;top:0;left:0;z-index:99999;background:#fff;color:#000;padding:8px';
        probe.innerHTML = '<button aria-label="Speichern">Löschen</button><img src="data:," />';
        globalThis.document.body.append(probe);
      });
      const probe = (await axeRun(a.page, '#axe-selbstprobe')).map((violation) => violation.id).sort();
      await a.page.evaluate(() => globalThis.document.getElementById('axe-selbstprobe')?.remove());
      if (JSON.stringify(probe) !== JSON.stringify(['image-alt', 'label-content-name-mismatch'])) {
        throw new Error(`Selbstprobe: erwartet image-alt und label-content-name-mismatch, gemeldet ${JSON.stringify(probe)}`);
      }
      const findings = [];
      for (const device of [a, b]) {
        await audit(device, 'Anmeldung', findings);
        await signInApp(device, FRESH);
        await eventually(`${device.id}: Karte „Willkommen“`, () => isShown(device, 'home-welcome'));
        await audit(device, 'neues Konto, Home mit Karte „Willkommen“', findings);
        for (const tab of ['quests', 'progress', 'explore', 'profile']) {
          await openTab(device, tab);
          await audit(device, `neues Konto, ${tab}`, findings);
        }
      }
      expectClean(findings, 'Neues Konto');
    });

    await step('A richtet das neue Konto ein: alle fünf Schritte, das Formular der Sprache und die neue Sprach-Lens ohne Verstoß', async () => {
      const findings = [];
      await openTab(a, 'home');
      await click(a, 'home-welcome-start');
      await shown(a, 'onboarding').waitFor({ timeout: TIMEOUT });
      for (const stat of ['DEV', 'FIT', 'LNG', 'KNW', 'GRW']) {
        await click(a, `onboarding-interest-${stat}`);
      }
      await shown(a, 'onboarding-language').pressSequentially('Japanisch', { delay: 20 });
      await audit(a, 'Kaltstart, Schritt 1', findings);
      for (let number = 2; number <= 5; number += 1) {
        await click(a, 'onboarding-next');
        await pause(300);
        await audit(a, `Kaltstart, Schritt ${number}`, findings);
      }
      await click(a, 'onboarding-finish');
      await shown(a, 'language-name').waitFor({ timeout: TIMEOUT });
      for (let page = 1; !(await isShown(a, 'language-save')); page += 1) {
        await audit(a, `Formular der Sprache, Seite ${page}`, findings);
        await click(a, 'language-next');
        await pause(300);
      }
      await audit(a, 'Formular der Sprache, letzte Seite', findings);
      await click(a, 'language-save');
      await shown(a, 'language-lens').waitFor({ timeout: TIMEOUT });
      await audit(a, 'neue Sprach-Lens', findings);
      expectClean(findings, 'Kaltstart');
    });

    await step('Beide wechseln zu einem Konto mit Daten wie von einem dritten Gerät; A stellt „Voll“ ein und wählt Titel und Lichtmotiv', async () => {
      for (const device of [a, b]) {
        await openTab(device, 'profile');
        await device.signOut();
        await signInApp(device, ACCOUNT);
      }
      const today = await todayOf(a);
      const { deviceId } = await a.session();
      const seed = exploreSeed(today, deviceId);
      await upload(a, [...seed.rows, ...campaignSeed(today, deviceId)]);
      await pause(1_000);
      await upload(a, [...seed.later, ...seed.events]);
      for (const device of [a, b]) {
        await openTab(device, 'quests');
        await eventually(`${device.id}: Quests und Kampagnen sind da`, async () => {
          const rows = await device.page.locator('[data-testid^="quest-row-"] >> visible=true').count();
          return rows >= 6 && (await device.page.locator('[data-testid^="campaign-card-"] >> visible=true', { hasText: SITE }).count()) > 0;
        });
      }
      await openTab(a, 'profile');
      await eventually('A: Titel und Licht von DEV sind frei', () => isShown(a, 'profile-light-DEV'));
      // Während eine Wahl gespeichert wird, sind die Knöpfe gesperrt; deshalb wiederholt `choose` den Tipp.
      await choose(a, 'profile-intensity-full', 'aria-checked');
      await choose(a, 'profile-title-DEV', 'aria-checked');
      await choose(a, 'profile-light-DEV', 'aria-checked');
    });

    for (const [index, world] of ['yoru', 'asa', 'sumi'].entries()) {
      const name = world[0].toUpperCase() + world.slice(1);
      await step(`${name}: alle Screens auf dem Smartphone und dem Desktop ohne Verstoß${index === 0 ? ', auf dem Desktop dazu die Befehlspalette' : ''}`, async () => {
        if (index > 0) {
          await switchWorld(a, b, world);
        }
        const findings = [];
        for (const device of [a, b]) {
          await tour(device, name, findings);
        }
        expectClean(findings, name);
      });
    }
  },
);
process.exit(passed ? 0 : 1);
