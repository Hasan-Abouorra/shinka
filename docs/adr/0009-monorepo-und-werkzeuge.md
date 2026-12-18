# 0009 Monorepo und Werkzeuge

- Status: angenommen am 8. Dezember 2026, abgeleitet aus den Grundprinzipien
- Grundlage: Konzeptdokument, Abschnitte „Technologiebewertung & Empfehlung“ und „Grundprinzipien“

## Entscheidung

- Ein Repository für App, Pakete, Verträge, Backend und Datenbank. Der pnpm-Workspace umfasst `apps/app`, `packages/*` (core, lenses, srs, ui) und `contracts`.
- Node.js 22. Node.js 24 ist die neuere LTS-Linie; der Wechsel lohnt sich spätestens mit ts-fsrs 6 (ADR 0008).
- `node-linker=hoisted`, weil Metro ein flaches `node_modules` erwartet. Damit fehlende Einträge in einer `package.json` nicht unbemerkt bleiben, prüft die Architekturregel `nur-deklarierte-pakete` jeden Import (ADR 0010).
- Pakete exportieren ihre TypeScript-Quellen direkt (`"exports": { ".": "./src/index.ts" }`), ohne eigenen Build. Importe stehen ohne Dateiendung, damit Metro, Vitest und tsc dieselben Pfade auflösen.
- TypeScript 6 streng: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `isolatedModules`.
- Vitest 5 führt die Tests aller Pakete in einem Lauf aus; Skripte laufen mit tsx.
- ESLint 10 mit typescript-eslint und den Regeln für React Hooks (`eslint.config.mjs`); Typen werden als Typen importiert, `==` und Konsolenausgaben sind im Produktivcode verboten.
- App: Expo SDK 58 mit React Native 0.88, React 19.3 und Expo Router. Die nativen Ordner entstehen erst beim Build und liegen nicht im Repository. Bundle-ID und Paketname werden vor dem ersten Store-Build festgelegt, weil sie danach kaum noch änderbar sind.
- Backend: Maven mit den Modulen `shinka-domain` und `shinka-app`, Elternprojekt `spring-boot-starter-parent` 4.2.0, Java 25.
- Versionen: npm-Werkzeuge sind exakt festgelegt, Expo-Module wählt `expo install` passend zur SDK, das Lockfile liegt im Repository.
- `pnpm verify` prüft den TypeScript-Teil vollständig: Lint, Typen, Tests, Verträge, OpenAPI und Architekturregeln.

## Bekannte Hinweise

- pnpm meldet einen unerfüllten Peer: `@react-native/community-cli-plugin` 0.88.1 erwartet `@react-native/metro-config` 0.88.1, installiert ist 0.88.2. Typprüfung, Web-Build und Darstellung funktionieren; beim nächsten SDK-Patch erneut prüfen.
- Die lokale Arbeitsumgebung dieses Schritts hatte keinen Zugriff auf Maven Central. Die Java-Domäne wurde mit dem JDK direkt übersetzt und getestet, alles mit Spring Boot prüft erst die CI.
