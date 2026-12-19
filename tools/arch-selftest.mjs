#!/usr/bin/env node
/**
 * Prüft die Architekturregeln selbst (ADR 0010).
 *
 * Für jede Regel in .dependency-cruiser.cjs legt das Skript eine kurzlebige Probedatei
 * mit einem verbotenen Import an und erwartet, dass dependency-cruiser genau diese Regel
 * meldet. So fällt auf, wenn eine Regel nach einer Änderung an der Konfiguration nichts
 * mehr prüft. Bestehende Dateien bleiben unberührt; Probedateien heißen __arch_probe*
 * und werden auch bei einem Fehler wieder entfernt.
 *
 * Aufruf: pnpm arch:selftest
 */
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const depcruise = join(root, 'node_modules', '.bin', 'depcruise');
const config = createRequire(import.meta.url)(join(root, '.dependency-cruiser.cjs'));

/** Jede Probe: Dateien (Pfad → Inhalt) und die Regel, die anschlagen muss. */
const PROBES = [
  {
    rule: 'keine-zyklen',
    files: {
      'packages/core/src/__arch_probe_a__.ts': "import { b } from './__arch_probe_b__';\nexport const a = b;\n",
      'packages/core/src/__arch_probe_b__.ts': "import { a } from './__arch_probe_a__';\nexport const b = () => a;\n",
    },
  },
  { rule: 'kern-ohne-abhaengigkeiten', files: { 'packages/core/src/__arch_probe__.ts': "export { z } from 'zod';\n" } },
  {
    rule: 'kern-ohne-abhaengigkeiten',
    files: { 'packages/core/src/__arch_probe__.ts': "export { readFileSync } from 'node:fs';\n" },
  },
  {
    rule: 'lenses-nur-mit-kern-und-zod',
    files: { 'packages/lenses/src/__arch_probe__.ts': "export { View } from 'react-native';\n" },
  },
  {
    rule: 'lenses-nur-mit-kern-und-zod',
    files: { 'packages/lenses/src/__arch_probe__.ts': "export { levelFromXp } from '../../core/src/xp';\n" },
  },
  {
    rule: 'wiederholung-nur-mit-kern-und-fsrs',
    files: { 'packages/srs/src/__arch_probe__.ts': "export { View } from 'react-native';\n" },
  },
  {
    rule: 'wiederholung-nur-mit-kern-und-fsrs',
    files: { 'packages/srs/src/__arch_probe__.ts': "export { rhythmStreak } from '../../core/src/rhythm';\n" },
  },
  {
    rule: 'sync-nur-mit-kern-und-powersync',
    files: { 'packages/sync/src/__arch_probe__.ts': "export { View } from 'react-native';\n" },
  },
  {
    rule: 'sync-nur-mit-kern-und-powersync',
    files: { 'packages/sync/src/__arch_probe__.ts': "export { rhythmStreak } from '../../core/src/rhythm';\n" },
  },
  {
    rule: 'designsystem-ohne-fachschemas',
    files: { 'packages/ui/src/__arch_probe__.ts': "export type { LensId } from '@shinka/lenses';\n" },
  },
  {
    rule: 'pakete-nur-ueber-ihren-einstieg',
    files: { 'apps/app/src/__arch_probe__.ts': "export { questXp } from '../../../packages/core/src/xp';\n" },
  },
  {
    rule: 'vertraege-nur-als-werkzeug',
    files: { 'apps/app/src/__arch_probe__.ts': "export { generateContractFiles } from '../../../contracts/src/generate';\n" },
  },
  {
    rule: 'vertraege-ohne-ui',
    files: { 'contracts/src/__arch_probe__.ts': "export { COLORS } from '@shinka/ui';\n" },
  },
  {
    rule: 'app-logik-ohne-routen',
    // Seit Schritt 4 liegt Home unter app/(tabs)/; die Testansicht ist eine Route, die bleibt.
    files: { 'apps/app/src/__arch_probe__.ts': "export { default } from '../app/sync';\n" },
  },
  {
    rule: 'keine-tests-im-produktivcode',
    files: { 'packages/core/src/__arch_probe__.ts': "export { fixedSource } from '../test/helpers';\n" },
  },
  {
    rule: 'keine-entwicklungsabhaengigkeiten-im-produktivcode',
    files: { 'packages/ui/src/__arch_probe__.ts': "export { describe } from 'vitest';\n" },
  },
  { rule: 'nur-deklarierte-pakete', files: { 'packages/ui/src/__arch_probe__.ts': "export { z } from 'zod';\n" } },
  {
    rule: 'nur-aufloesbare-importe',
    files: { 'packages/core/src/__arch_probe__.ts': "export { default } from 'gibt-es-nicht';\n" },
  },
];

function violatedRules(paths) {
  const run = spawnSync(depcruise, [...paths, '--config', '.dependency-cruiser.cjs', '--output-type', 'json'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (!run.stdout) {
    throw new Error(`dependency-cruiser lieferte keine Ausgabe:\n${run.stderr}`);
  }
  return new Set(JSON.parse(run.stdout).summary.violations.map((violation) => violation.rule.name));
}

const failures = [];
const untested = config.forbidden.map((rule) => rule.name).filter((name) => !PROBES.some((p) => p.rule === name));
for (const name of untested) {
  failures.push(`Regel ${name} hat keine Probe in tools/arch-selftest.mjs`);
}

for (const probe of PROBES) {
  const paths = Object.keys(probe.files);
  try {
    for (const [path, content] of Object.entries(probe.files)) {
      if (existsSync(join(root, path))) {
        throw new Error(`${path} existiert bereits`);
      }
      writeFileSync(join(root, path), content);
    }
    const rules = violatedRules(paths);
    const line = `${probe.rule} ← ${Object.values(probe.files)[0].trim().split('\n')[0]}`;
    if (rules.has(probe.rule)) {
      console.log(`  ✓ ${line}`);
    } else {
      failures.push(`${line}: gemeldet wurde nur [${[...rules].join(', ')}]`);
    }
  } finally {
    for (const path of paths) {
      rmSync(join(root, path), { force: true });
    }
  }
}

if (failures.length > 0) {
  console.error(`\nArchitekturregeln prüfen nicht, was sie sollen:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\n${PROBES.length} Proben, alle ${config.forbidden.length} Regeln schlagen an.`);
