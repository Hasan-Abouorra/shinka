# 0006 Verträge: OpenAPI und JSON Schema aus Zod

- Status: angenommen am 8. Dezember 2026 als E6, mit Auflage R2
- Grundlage: Konzeptdokument, Abschnitte „Verbindliche Anforderungen“ und „Qualität, Tests & Deployment“

## Entscheidung

- Die Endpunkte beschreibt OpenAPI 3.1 in `contracts/openapi/shinka-api.yaml`.
- Zod 4 ist die einzige Quelle der Lens-Schemas. `pnpm contracts:export` erzeugt daraus JSON Schema 2020-12 in `contracts/schemas`. Spring Boot prüft Nutzlasten mit dem networknt-Validator gegen genau diese Dateien.
- Jede Nutzlast trägt ihre Version im Feld `v`. Eine Familie hat lückenlose Versionen ab 1, und jede ältere Version hat eine Migration auf die nächste. Exportiert werden alle Versionen; der Server nimmt nur an, wofür es ein Schema gibt.

## Was sich nicht verlustfrei exportieren lässt

Nicht jede Zod-Funktion hat eine Entsprechung in JSON Schema, und JavaScript und Java lesen manche Muster verschieden. Für Lens-Schemas gilt deshalb:

| Regel | Grund |
| --- | --- |
| Gesperrt: `refine`, `superRefine`, `check`, `transform`, `preprocess`, `pipe`, `default`, `prefault`, `catch`, `overwrite`, `custom`, `date`, `bigint`, `coerce`, `email`, `url`, `uuid` | Sie verschwinden beim Export still oder werden zu bloßen Formathinweisen, die Validatoren verschieden auslegen |
| Textlängen als Muster mit u-Flag statt `min`/`max` | Zod zählt UTF-16-Einheiten, JSON Schema Zeichen; 200 Emojis wären sonst in TypeScript zu lang und in Java erlaubt |
| Musterende `(?![\s\S])` statt `$` | `$` passt in Java auch vor einem abschließenden Zeilenumbruch |
| `[!-~]` statt `\S` in URLs | `\s` umfasst in JavaScript und Java verschiedene Zeichen |
| Nur strikte Objekte | Unbekannte Felder werden auf beiden Seiten abgelehnt |

Der Export bricht bei einem Verstoß ab (`contracts/src/contract-schema.ts`), und ein Test durchsucht die Schema-Quellen nach gesperrten Funktionen. Regeln über mehrere Felder gehören in die Domänenlogik, nicht ins Schema.

## Auflage: automatisierte Schema- und Vertragstests

| Prüfung | Befehl |
| --- | --- |
| Exportierte Dateien entsprechen den Quellen | `pnpm contracts:check` |
| Zod und Ajv urteilen über alle Beispiel-Nutzlasten gleich | `pnpm test`, `contracts/test/parity.test.ts` |
| Der Java-Validator urteilt über dieselben Dateien gleich | `mvn verify`, `PayloadSchemaParityTest` |
| OpenAPI ist gültig und passt zu Operationen und Ergebnissen des Kerns | `pnpm contracts:lint`, `contracts/test/openapi.test.ts` |
| Java-Tabellen für Konfliktregeln und Schlüssel passen zu den erzeugten Dateien | `ContractAlignmentTest` |

Die Beispiel-Nutzlasten liegen in `contracts/fixtures`, je Schema gültige und ungültige, darunter Grenzfälle mit Emojis und Zeilenumbrüchen.
