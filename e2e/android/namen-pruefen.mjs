#!/usr/bin/env node
/**
 * Prüft einen Bildschirm der App auf Android, wie `uiautomator dump` ihn liefert (ADR 0043, Punkt 3): Jedes
 * anklickbare Element der App braucht einen Namen für TalkBack, also eigenen Text, eine Beschreibung
 * (`content-desc`) oder Text in einem seiner Kinder, den TalkBack dann vorliest. Elemente anderer Pakete, etwa der
 * Systemleiste, zählen nicht.
 *
 * Liest das XML von `uiautomator dump` oder das JSON von `maestro hierarchy`. uiautomator liefert nichts, solange sich
 * auf dem Bildschirm etwas bewegt, etwa eine laufende Uhr in der Fitness-Lens; Maestro liest den Baum trotzdem.
 *
 * Aufruf: node e2e/android/namen-pruefen.mjs <abbild.xml|abbild.json> <Name des Screens>
 *         node e2e/android/namen-pruefen.mjs --selbstprobe
 * Exit 0, wenn alles einen Namen hat; sonst 1 mit einer Zeile je Element ohne Namen.
 */
import { readFileSync } from 'node:fs';

const PACKAGE = 'app.shinka';

/** Liest die Knoten aus dem XML von uiautomator, mit ihren Attributen und Kindern. */
export function parseDump(xml) {
  const root = { attributes: {}, children: [] };
  const stack = [root];
  const tag = /<(\/?)node\b([^>]*?)(\/?)>/g;
  for (const match of xml.matchAll(tag)) {
    const [, closing, body, selfClosing] = match;
    if (closing === '/') {
      stack.pop();
      continue;
    }
    const attributes = {};
    for (const attribute of body.matchAll(/([\w-]+)="([^"]*)"/g)) {
      attributes[attribute[1]] = attribute[2]
        .replaceAll('&quot;', '"')
        .replaceAll('&apos;', "'")
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&#10;', ' ')
        .replaceAll('&amp;', '&');
    }
    const node = { attributes, children: [] };
    stack.at(-1).children.push(node);
    if (selfClosing !== '/') {
      stack.push(node);
    }
  }
  return root;
}

/**
 * Liest das JSON von `maestro hierarchy` in dieselbe Form: Attribute als Text, `accessibilityText` als Beschreibung.
 * Teilbäume der Systemleisten fallen weg; was bleibt, zählt als App, weil das JSON kein Paket nennt.
 */
export function parseMaestro(json) {
  const convert = (node) => {
    const raw = node.attributes ?? {};
    const resourceId = raw['resource-id'] ?? '';
    if (resourceId.startsWith('com.android.systemui:') || /^android:id\/(statusBarBackground|navigationBarBackground)$/.test(resourceId)) {
      return null;
    }
    const flag = (name) => String(node[name] ?? raw[name] ?? '');
    return {
      attributes: {
        text: raw.text ?? '',
        'content-desc': raw.accessibilityText ?? raw['content-desc'] ?? '',
        'resource-id': resourceId,
        class: raw.class ?? raw.className ?? '',
        bounds: raw.bounds ?? '',
        package: raw.package ?? PACKAGE,
        clickable: flag('clickable'),
        enabled: flag('enabled') === '' ? 'true' : flag('enabled'),
      },
      children: (node.children ?? []).map(convert).filter((child) => child !== null),
    };
  };
  return { attributes: {}, children: [convert(json)].filter((node) => node !== null) };
}

/** Erkennt das Format am ersten Zeichen; `maestro hierarchy` schreibt vor das JSON manchmal Meldungen. */
export function parseAny(text) {
  const start = text.search(/[<{]/);
  if (start >= 0 && text[start] === '{') {
    return parseMaestro(JSON.parse(text.slice(start)));
  }
  return parseDump(text);
}

const ownName = (node) => `${node.attributes.text ?? ''}${node.attributes['content-desc'] ?? ''}`.trim();

function hasName(node) {
  return ownName(node) !== '' || node.children.some(hasName);
}

/** Alle anklickbaren, aktiven Elemente der App ohne Namen und die Zahl der geprüften. */
export function unnamed(root) {
  const found = [];
  let checked = 0;
  const visit = (node) => {
    const { attributes } = node;
    if (attributes.package === PACKAGE && attributes.clickable === 'true' && attributes.enabled !== 'false') {
      checked += 1;
      if (!hasName(node)) {
        found.push(`${attributes.class ?? 'Element'} ${attributes['resource-id'] || '(ohne Kennung)'} bei ${attributes.bounds ?? '?'}`);
      }
    }
    node.children.forEach(visit);
  };
  visit(root);
  return { checked, found };
}

const SELF_TEST = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="app.shinka" content-desc="" clickable="false" enabled="true" bounds="[0,0][1080,2340]">
<node index="0" text="" resource-id="mit-text" class="android.view.ViewGroup" package="app.shinka" content-desc="" clickable="true" enabled="true" bounds="[0,0][540,200]"><node index="0" text="Speichern" resource-id="" class="android.widget.TextView" package="app.shinka" content-desc="" clickable="false" enabled="true" bounds="[10,10][500,190]" /></node>
<node index="1" text="" resource-id="mit-beschreibung" class="android.view.ViewGroup" package="app.shinka" content-desc="Schließen" clickable="true" enabled="true" bounds="[540,0][1080,200]" />
<node index="2" text="" resource-id="ohne-namen" class="android.view.ViewGroup" package="app.shinka" content-desc="" clickable="true" enabled="true" bounds="[0,200][200,400]"><node index="0" text="" resource-id="" class="android.view.View" package="app.shinka" content-desc="" clickable="false" enabled="true" bounds="[0,200][200,400]" /></node>
<node index="3" text="" resource-id="gesperrt" class="android.view.ViewGroup" package="app.shinka" content-desc="" clickable="true" enabled="false" bounds="[200,200][400,400]" />
</node>
<node index="1" text="" resource-id="com.android.systemui:id/back" class="android.widget.ImageView" package="com.android.systemui" content-desc="" clickable="true" enabled="true" bounds="[0,2200][300,2340]" />
</hierarchy>`;

/** Dieselbe Probe im Format von `maestro hierarchy`, mit Systemleiste, die nicht zählt. */
const SELF_TEST_MAESTRO = {
  attributes: {},
  children: [
    {
      attributes: { 'resource-id': 'mit-text', bounds: '[0,0][540,200]' },
      clickable: true,
      enabled: true,
      children: [{ attributes: { text: 'Speichern' }, children: [] }],
    },
    { attributes: { 'resource-id': 'mit-beschreibung', accessibilityText: 'Schließen' }, clickable: true, enabled: true, children: [] },
    { attributes: { 'resource-id': 'ohne-namen', bounds: '[0,200][200,400]' }, clickable: true, enabled: true, children: [{ attributes: {}, children: [] }] },
    { attributes: { 'resource-id': 'gesperrt' }, clickable: true, enabled: false, children: [] },
    { attributes: { 'resource-id': 'com.android.systemui:id/nav_buttons' }, children: [{ attributes: { 'resource-id': 'com.android.systemui:id/back' }, clickable: true, children: [] }] },
  ],
};

function main(argv) {
  if (argv[0] === '--selbstprobe') {
    const xml = unnamed(parseAny(SELF_TEST));
    const json = unnamed(parseAny(`Verbunden\n${JSON.stringify(SELF_TEST_MAESTRO)}`));
    const ok = [xml, json].every(({ checked, found }) => checked === 3 && found.length === 1 && found[0].includes('ohne-namen'));
    console.log(
      ok
        ? 'Selbstprobe: in beiden Formaten 3 Elemente geprüft, das ohne Namen erkannt'
        : `Selbstprobe gescheitert: ${JSON.stringify({ xml, json })}`,
    );
    return ok ? 0 : 1;
  }
  const [file, screen = file] = argv;
  const { checked, found } = unnamed(parseAny(readFileSync(file, 'utf8')));
  if (checked === 0) {
    console.log(`${screen}: keine anklickbaren Elemente der App gefunden; der Bildschirm zeigt die App wohl nicht`);
    return 1;
  }
  if (found.length > 0) {
    console.log(`${screen}: ${found.length} von ${checked} anklickbaren Elementen ohne Namen für TalkBack: ${found.join('; ')}`);
    return 1;
  }
  console.log(`${screen}: alle ${checked} anklickbaren Elemente haben einen Namen für TalkBack`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = main(process.argv.slice(2));
}
