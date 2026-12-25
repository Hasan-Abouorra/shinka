#!/usr/bin/env node
/**
 * Prüft die Layouts von Widget „Heute“ und Timer auf dem Sperrbildschirm (ADR 0035, Punkte 8 und 9) ohne Gerät: Babel
 * wandelt die beiden Dateien um wie Metro für Android, und die Laufzeit von expo-widgets zeichnet sie mit Beispielen.
 * Das Ergebnis ist der Baum, den Android in RemoteViews übersetzt. Unbekannte Bausteine zeigt Android als „View not
 * found“, unbekannte Modifier übergeht es; beides fällt hier auf. Ob das Widget auf einem Homescreen liegt, prüft
 * dieses Skript nicht; dass die App den Stand ablegt und die Benachrichtigung zeigt, prüft der Emulator in run.sh.
 * Aufruf aus dem Wurzelverzeichnis: node e2e/android/widget-layouts.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = path.join(ROOT, 'apps', 'app');
const require = createRequire(path.join(APP, 'package.json'));

/** Was expo-widgets 58 auf Android zeichnen kann (ExpoWidgetEmittableTree.kt); alles andere wird „View not found“. */
const VIEWS = new Set([
  'BoxView',
  'CheckboxView',
  'CircularProgressIndicatorView',
  'ColumnView',
  'ImageView',
  'LazyColumnView',
  'LinearProgressIndicatorView',
  'LoadingIndicatorView',
  'RadioButtonView',
  'react.fragment',
  'RowView',
  'SpacerView',
  'SwitchView',
  'TextView',
  'Button',
  'FilledTonalButton',
  'OutlinedButton',
  'ElevatedButton',
  'TextButton',
]);
/** Modifier, die Android übersetzt; andere übergeht es stillschweigend. */
const MODIFIERS = new Set([
  'paddingAll',
  'padding',
  'size',
  'width',
  'height',
  'wrapContentWidth',
  'wrapContentHeight',
  'fillMaxSize',
  'fillMaxWidth',
  'fillMaxHeight',
  'background',
  'cornerRadius',
  'clickable',
  'openURL',
]);

const steps = [];
function step(title, run) {
  steps.push({ title, run });
}

/** Wandelt eine Datei um wie Metro für Android; die Anweisung 'widget' macht aus der Funktion Text. */
function transform(file) {
  const babel = require('@babel/core');
  return babel.transformFileSync(file, {
    cwd: APP,
    root: APP,
    babelrc: false,
    configFile: false,
    presets: [require.resolve('babel-preset-expo')],
    caller: { name: 'metro', platform: 'android', bundler: 'metro', isDev: false, supportsStaticESM: false },
    sourceType: 'module',
  }).code;
}

/** Lädt eine Datei der App; `expo-widgets` merkt sich die Layouts, andere Pakete braucht der Text nicht. */
function loadLayouts(files) {
  const captured = {};
  const widgets = {
    createWidget: (name, layout, initialProps) => {
      captured[name] = { layout, initialProps };
      return {};
    },
    createCustomNotification: (name, layout) => {
      captured[name] = { layout };
      return {};
    },
  };
  const load = (file) => {
    const module = { exports: {} };
    const local = (id) => {
      if (id === 'expo-widgets') {
        return widgets;
      }
      if (id.startsWith('.')) {
        const base = path.resolve(path.dirname(file), id);
        const found = ['.tsx', '.ts'].map((ext) => base + ext).find((candidate) => fs.existsSync(candidate));
        if (found === undefined) {
          throw new Error(`${id} aus ${path.relative(ROOT, file)} nicht gefunden`);
        }
        return load(found);
      }
      if (id.startsWith('@babel/runtime')) {
        return require(id);
      }
      return {};
    };
    new Function('require', 'module', 'exports', transform(file))(local, module, module.exports);
    return module.exports;
  };
  for (const file of files) {
    load(path.join(APP, file));
  }
  return captured;
}

let runtime = null;

/** Zeichnet ein Layout in der Laufzeit, die Android mit Hermes ausführt. */
function render(layout, props, colorScheme) {
  runtime.__expoWidgetLayout = vm.runInContext(`(${layout})`, runtime);
  return runtime.__expoWidgetRender(props, { colorScheme, configuration: {}, materialColors: { light: {}, dark: {} } });
}

/** Alle Knoten eines Baums, mit Prüfung von Baustein und Modifiern. */
function nodesOf(tree, where) {
  const nodes = [];
  const visit = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!VIEWS.has(node.type)) {
      throw new Error(`${where}: Baustein ${JSON.stringify(node.type)} gibt es auf Android nicht`);
    }
    for (const modifier of node.props?.modifiers ?? []) {
      if (!MODIFIERS.has(modifier.$type)) {
        throw new Error(`${where}: Modifier ${JSON.stringify(modifier.$type)} übergeht Android`);
      }
    }
    nodes.push(node);
    visit(node.props?.children);
  };
  visit(tree);
  return nodes;
}

function textsOf(nodes) {
  return nodes.filter((node) => node.type === 'TextView').map((node) => node.props.text);
}

function expectEqual(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: ${JSON.stringify(actual)} statt ${JSON.stringify(expected)}`);
  }
}

let layouts = null;
const SIGNED_IN = {
  day: 'Freitag, 25. Dezember',
  progress: '2 von 5 erledigt',
  share: 0.4,
  label: 'Hauptquest',
  main: 'Ein sehr langer Titel einer Quest, der auf dem Homescreen höchstens zwei Zeilen bekommt',
  bg: '#FFFFFF',
  ink: '#0F1B3D',
  muted: '#56607F',
  bar: '#17803D',
  track: '#E6EAF4',
};

step('Die Laufzeit von expo-widgets für Android bauen, wie Gradle sie in die App legt', () => {
  const widgets = path.dirname(require.resolve('expo-widgets/package.json'));
  const output = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shinka-widgets-')), 'expo_widgets_bundle.bundle');
  const result = spawnSync(process.execPath, [path.join(widgets, 'scripts', 'build-bundle.mjs'), APP, 'android', output], {
    cwd: APP,
    encoding: 'utf8',
  });
  if (result.status !== 0 || !fs.existsSync(output)) {
    throw new Error(`Bau gescheitert: ${(result.stderr || result.stdout).slice(-600)}`);
  }
  runtime = vm.createContext({});
  runtime.globalThis = runtime;
  vm.runInContext(fs.readFileSync(output, 'utf8'), runtime, { filename: 'expo_widgets_bundle.js' });
  if (typeof runtime.__expoWidgetRender !== 'function') {
    throw new Error('Die Laufzeit stellt __expoWidgetRender nicht bereit');
  }
});

step('Widget und Timer aus dem Code lesen, wie Metro sie für Android umwandelt', () => {
  layouts = loadLayouts(['src/widget/today-widget.tsx', 'src/lock/timer-layout.tsx']);
  expectEqual(Object.keys(layouts).sort(), ['Heute', 'Timer'], 'Registrierte Layouts');
  for (const [name, entry] of Object.entries(layouts)) {
    if (typeof entry.layout !== 'string' || !entry.layout.startsWith('function')) {
      throw new Error(`${name}: Das Layout ist kein Text; fehlt die Anweisung 'widget'?`);
    }
  }
});

step('Das Widget zeigt vor der Anmeldung nichts aus einem Konto, und Antippen öffnet die App', () => {
  const tree = render(layouts.Heute.layout, layouts.Heute.initialProps, 'dark');
  const nodes = nodesOf(tree, 'Widget abgemeldet');
  expectEqual(textsOf(nodes), ['SHINKA', 'Nicht angemeldet', '', 'Öffne SHINKA, um deinen Tag zu sehen.'], 'Texte');
  expectEqual(tree.props.modifiers.find((modifier) => modifier.$type === 'openURL')?.url, 'shinka://', 'Ziel beim Antippen');
});

step('Das Widget zeigt Datum, Fortschritt mit Balken und die Hauptquest in höchstens zwei Zeilen', () => {
  const nodes = nodesOf(render(layouts.Heute.layout, SIGNED_IN, 'light'), 'Widget angemeldet');
  expectEqual(textsOf(nodes), [SIGNED_IN.day, SIGNED_IN.progress, SIGNED_IN.label, SIGNED_IN.main], 'Texte');
  const bar = nodes.find((node) => node.type === 'LinearProgressIndicatorView');
  expectEqual([bar?.props.progress, bar?.props.color, bar?.props.trackColor], [0.4, SIGNED_IN.bar, SIGNED_IN.track], 'Balken');
  expectEqual(nodes.find((node) => node.props.text === SIGNED_IN.main)?.props.maxLines, 2, 'Zeilen der Hauptquest');
  expectEqual(nodes[0].props.modifiers.find((modifier) => modifier.$type === 'background')?.color, SIGNED_IN.bg, 'Hintergrund');
});

step('Der Timer zeigt Pause und Fokus mit Restzeit, hell und dunkel lesbar', () => {
  const samples = [
    { title: 'Pause', line: 'noch 1:25 · bis 14:31', share: 0.94 },
    { title: 'Fokus pausiert', line: 'noch 12 Min.', share: 0.48 },
  ];
  const inks = new Set();
  for (const scheme of ['light', 'dark']) {
    for (const props of samples) {
      const layout = render(layouts.Timer.layout, props, scheme);
      if (layout.collapsed === undefined) {
        throw new Error('Ohne Abschnitt collapsed lehnt Android die Benachrichtigung ab');
      }
      const nodes = nodesOf(layout.collapsed, `Timer ${scheme}`);
      expectEqual(textsOf(nodes), [props.title, props.line], 'Texte');
      expectEqual(nodes.find((node) => node.type === 'LinearProgressIndicatorView')?.props.progress, props.share, 'Balken');
      inks.add(nodes.find((node) => node.type === 'TextView')?.props.color);
    }
  }
  if (inks.size !== 2) {
    throw new Error('Hell und dunkel nutzen dieselbe Schriftfarbe; auf einem der beiden Hintergründe ist sie kaum lesbar');
  }
});

let failed = false;
for (const [index, { title, run }] of steps.entries()) {
  console.log(`Schritt ${index + 1} von ${steps.length}: ${title}`);
  try {
    run();
  } catch (error) {
    console.log(`FEHLER: ${error instanceof Error ? error.message : String(error)}`);
    failed = true;
    break;
  }
}
console.log(failed ? 'Nicht bestanden' : `Bestanden: ${steps.length} Schritte`);
process.exit(failed ? 1 : 0);
