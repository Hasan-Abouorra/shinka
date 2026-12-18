/**
 * Architekturregeln für den TypeScript-Teil (ADR 0010).
 * Prüfung: `pnpm arch:check`, lokal und in der CI. Jede Regel nennt ihren Grund.
 * Die Gegenstücke im Backend stehen in apps/api/shinka-app/src/test/java/app/shinka/api/ArchitectureTest.java.
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
const PRODUCTION_CODE = '^(packages/[^/]+/src|contracts/src|apps/app/(app|src))/';

module.exports = {
  forbidden: [
    {
      name: 'keine-zyklen',
      severity: 'error',
      comment: 'Zyklen machen Module untrennbar; jedes Modul soll für sich verständlich und testbar bleiben.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'kern-ohne-abhaengigkeiten',
      severity: 'error',
      comment:
        'Der Domänenkern (XP, Rhythmus, Ereignisse, Sync-Regeln) hängt von nichts ab: kein npm-Paket, kein Node-Modul, keine UI.',
      from: { path: '^packages/core/src/' },
      to: { pathNot: '^packages/core/src/' },
    },
    {
      name: 'lenses-nur-mit-kern-und-zod',
      severity: 'error',
      comment:
        'Lens-Schemas hängen nur vom Kern und von Zod ab. Ansichten ordnet die App zu (apps/app/src/lens-views.ts).',
      from: { path: '^packages/lenses/src/' },
      to: { pathNot: ['^packages/lenses/src/', '^packages/core/src/index\\.ts$', '^node_modules/zod/'] },
    },
    {
      name: 'wiederholung-nur-mit-kern-und-fsrs',
      severity: 'error',
      comment: 'Die Wiederholungsplanung kennt nur den Kern und ts-fsrs, weder UI noch Lens-Schemas (ADR 0008).',
      from: { path: '^packages/srs/src/' },
      to: { pathNot: ['^packages/srs/src/', '^packages/core/src/index\\.ts$', '^node_modules/ts-fsrs/'] },
    },
    {
      name: 'sync-nur-mit-kern-und-powersync',
      severity: 'error',
      comment:
        'Die Sync-Anbindung kennt nur den Kern und den gemeinsamen Teil von PowerSync. Welche Datenbank sie öffnet (Web oder Gerät), entscheidet die App (ADR 0018).',
      from: { path: '^packages/sync/src/' },
      to: { pathNot: ['^packages/sync/src/', '^packages/core/src/index\\.ts$', '^node_modules/@powersync/common/'] },
    },
    {
      name: 'designsystem-ohne-fachschemas',
      severity: 'error',
      comment: 'Das Designsystem kennt weder Lens-Schemas noch Wiederholungsplanung, Sync, Verträge oder App.',
      from: { path: '^packages/ui/src/' },
      to: { path: ['^packages/(lenses|srs|sync)/', '^contracts/', '^apps/', '^@shinka/(lenses|srs|sync|contracts|app)$'] },
    },
    {
      name: 'pakete-nur-ueber-ihren-einstieg',
      severity: 'error',
      comment: 'Andere Pakete und die App nutzen ein Paket nur über src/index.ts, damit seine Interna austauschbar bleiben.',
      from: { path: '^(apps/app|contracts)/' },
      to: { path: '^packages/[^/]+/src/', pathNot: '^packages/[^/]+/src/index\\.ts$' },
    },
    {
      name: 'vertraege-nur-als-werkzeug',
      severity: 'error',
      comment: 'contracts erzeugt und prüft Schemas beim Bauen; App und Pakete importieren es nie zur Laufzeit.',
      from: { pathNot: '^contracts/' },
      to: { path: '^contracts/' },
    },
    {
      name: 'vertraege-ohne-ui',
      severity: 'error',
      comment: 'Die Verträge entstehen aus Kern und Lenses, nicht aus Darstellung.',
      from: { path: '^contracts/' },
      to: { path: ['^packages/ui/', '^apps/', '^@shinka/(ui|app)$'] },
    },
    {
      name: 'app-logik-ohne-routen',
      severity: 'error',
      comment: 'Routen unter app/ setzen Screens zusammen; Code unter src/ hängt nie von Routen ab.',
      from: { path: '^apps/app/src/' },
      to: { path: '^apps/app/app/' },
    },
    {
      name: 'keine-tests-im-produktivcode',
      severity: 'error',
      comment: 'Produktivcode importiert keine Testdateien und keine Testhilfen.',
      from: { path: PRODUCTION_CODE },
      to: { path: '(^|/)test/|\\.test\\.tsx?$' },
    },
    {
      name: 'keine-entwicklungsabhaengigkeiten-im-produktivcode',
      severity: 'error',
      comment: 'Was zur Laufzeit gebraucht wird, steht in dependencies, nicht in devDependencies.',
      from: { path: PRODUCTION_CODE, pathNot: '^contracts/' },
      to: { dependencyTypes: ['npm-dev'] },
    },
    {
      name: 'nur-deklarierte-pakete',
      severity: 'error',
      comment:
        'Jedes Paket deklariert, was es importiert. Das flache node_modules (ADR 0009) würde fehlende Einträge sonst verdecken.',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'nur-aufloesbare-importe',
      severity: 'error',
      comment: 'Ein Import, den das Werkzeug nicht auflösen kann, würde jede andere Regel unterlaufen.',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    // npm-Pakete bleiben als Ziele im Graphen, nur ihr Inneres wird nicht verfolgt.
    // Ein exclude auf node_modules würde Importe von Paketen unsichtbar machen.
    doNotFollow: { path: 'node_modules' },
    // Nur eigene Build-Ausgaben; ein allgemeines dist/ träfe auch Pakete wie vitest/dist.
    exclude: { path: '^(apps|packages)/[^/]+/(dist|coverage|\\.expo)/' },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'react-native', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.d.ts'],
      mainFields: ['types', 'module', 'main'],
    },
  },
};
