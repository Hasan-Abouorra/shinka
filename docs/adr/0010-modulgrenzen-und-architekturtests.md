# 0010 Modulgrenzen und Architekturtests

- Status: angenommen am 8. Dezember 2026, abgeleitet aus dem Grundprinzip „Klare Trennung von Domänenlogik, UI und Infrastruktur“

## Entscheidung

Abhängigkeiten zeigen nur in eine Richtung:

```
apps/app ──► packages/lenses ──► packages/core
    │              │
    │              └──► zod
    ├──► packages/srs ──► packages/core, ts-fsrs
    └──► packages/ui
contracts (nur Build und CI) ──► packages/lenses, packages/core
apps/api/shinka-app ──► apps/api/shinka-persistence ──► apps/api/shinka-domain
                   └──────────────────────────────► apps/api/shinka-domain
```

- `packages/core` hängt von nichts ab: kein npm-Paket, kein Node-Modul, keine UI.
- `packages/lenses` kennt nur den Kern und Zod. Jede Lens liegt in einem eigenen Ordner unter `src/lenses` und bringt ihre versionierten Schemas und ihre Signale für die Typerkennung mit; Karte und Detailansicht ordnet die App in `apps/app/src/lens-views.ts` zu.
- `packages/srs` kennt nur den Kern und ts-fsrs (ADR 0008).
- `packages/ui` kennt weder Lens-Schemas noch Verträge noch die App.
- `contracts` erzeugt und prüft Verträge beim Bauen; zur Laufzeit importiert es niemand.
- Im Backend hat `shinka-domain` keine Abhängigkeiten außer für Tests. Der Datenbankzugriff steckt in `shinka-persistence` (reines JDBC, ohne Spring, ADR 0016), Spring und Jackson in `shinka-app`; beide erfüllen Ports der Domäne.

## Durchsetzung

| Ebene | Werkzeug | Was geprüft wird |
| --- | --- | --- |
| TypeScript | dependency-cruiser, `pnpm arch:check` | 13 Regeln in `.dependency-cruiser.cjs`, unter anderem keine Zyklen, Kern ohne Abhängigkeiten, Pakete nur über ihren Einstieg, keine Entwicklungsabhängigkeiten im Produktivcode, nur deklarierte Pakete |
| Regeln selbst | `pnpm arch:selftest` | Legt für jede Regel eine Probedatei mit einem verbotenen Import an und erwartet genau diese Meldung; eine Regel ohne Probe lässt den Test scheitern |
| App | TypeScript | `LENS_VIEWS satisfies Record<LensId, LensView>`: Fehlt die Ansicht einer Lens, bricht die Typprüfung |
| Backend-Module | Maven Enforcer | `shinka-domain` darf nur Testabhängigkeiten haben; `shinka-persistence` kein Spring |
| Backend-Klassen | ArchUnit, `ArchitectureTest` | Domäne ohne Spring, Jackson, JSON-Schema-Bibliothek, JDBC und ohne Abhängigkeit auf die Anwendung; die JSON-Schema-Bibliothek nur im Paket `schema`; keine Zyklen |

## Eine neue Lens hinzufügen

1. Ordner `packages/lenses/src/lenses/<lens>` mit Quest-Schema, eigenen Elementarten, Ereignissen und Signalen für die Typerkennung (`capture.ts`) anlegen; Beispielsätze in `packages/lenses/test/capture-examples.ts` ergänzen.
2. Die Lens in `LENS_MODULES` (`packages/lenses/src/catalog.ts`) eintragen.
3. Ihre Ansicht in `apps/app/src/lens-views.ts` ergänzen.
4. `pnpm contracts:export` ausführen und für jedes neue Schema Beispiel-Nutzlasten in `contracts/fixtures` anlegen.

Kern, Server-Code und Datenbankschema bleiben unverändert. Neue Ereignistypen sind die Ausnahme: Sie entstehen im Kern, weil XP und Fortschritt daraus berechnet werden, und der Server führt ihre Schlüsselvorlage in `DedupKeys`. Fehlt sie dort, meldet `ContractAlignmentTest` den Unterschied zu `contracts/generated/dedup-keys.properties`.

## Erfahrung aus dem ersten Lauf

Die Selbstprobe hat zwei Lücken der ersten Regeldatei gefunden. Ein Ausschluss von `node_modules` machte Importe von npm-Paketen unsichtbar, und ein allgemeiner Ausschluss von `dist/` traf auch Pakete wie `vitest/dist`. Beides ist behoben, und die Proben verhindern, dass es zurückkommt.
