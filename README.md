# SHINKA

Personal Productivity Universe: eine adaptive To-do- und Productivity-App für iOS, Android und Web. Produktkonzept, Architektur und Freigaben stehen im [Konzeptdokument](https://claude.ai/artifact/Wr3uVYXp1Vzz7TfKX9h7Tb), die Architekturentscheidungen in [docs/adr](docs/adr).

Dieser Stand ist das Fundament für das MVP: Projektstruktur, Domänenkern mit Typerkennung und Wiederholungsplanung, Verträge, Datenbankschema, Backend-Grundgerüst und Architekturtests. Screens und Synchronisierung folgen der Roadmap. Was davon tatsächlich läuft, was nur ein Gerüst ist und welche Risiken offen sind, steht in der [technischen Bestandsaufnahme](docs/bestandsaufnahme.md).

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `apps/app` | Expo-App für iOS, Android und Web mit Expo Router |
| `apps/api` | Backend: `shinka-domain` mit reiner Fachlogik, `shinka-persistence` mit Datenbankzugriff über JDBC, `shinka-app` mit Spring Boot für Web und Sicherheit |
| `packages/core` | Domänenkern ohne UI: IDs, Ereignisse, XP, Wochenrhythmus, Konfliktregeln |
| `packages/lenses` | Lens-Katalog, eine Lens pro Ordner, mit versionierten Zod-Schemas und Signalen für die Typerkennung |
| `packages/srs` | Wiederholungsplanung nach FSRS für das Sprachmodul |
| `packages/ui` | Designsystem: Tokens der Welten Yoru, Asa und Sumi |
| `contracts` | Erzeugte JSON Schemas, Beispiel-Nutzlasten, Regeldateien für Java, OpenAPI |
| `db/migrations`, `db/tests` | Flyway-Migrationen und SQL-Prüfungen ihrer Zusagen |
| `sync` | Sync Streams für PowerSync, ab Roadmap-Schritt 3 |
| `infra` | Docker Compose für die lokale Datenbank |
| `docs/adr` | Architekturentscheidungen |
| `tools` | Selbstprobe der Architekturregeln |

## Voraussetzungen

- Node.js 22 (`.nvmrc`) und pnpm 10.28 über Corepack: `corepack enable`
- JDK 25 und Maven 3.9 für das Backend
- Docker für die lokale Datenbank

## Befehle

| Befehl | Wirkung |
| --- | --- |
| `pnpm install` | Abhängigkeiten installieren |
| `pnpm verify` | Lint, Typen, Tests, Verträge, OpenAPI, Architekturregeln und deren Selbstprobe |
| `pnpm contracts:export` | Verträge neu erzeugen, nachdem sich Zod-Schemas oder Regeln im Kern geändert haben |
| `pnpm --filter @shinka/app web` | App im Browser starten |
| `pnpm --filter @shinka/app export:web` | Web-Build nach `apps/app/dist` |
| `mvn -f apps/api/pom.xml verify` | Backend bauen und testen, einschließlich Schema-Parität und ArchUnit |
| `docker compose -f infra/docker-compose.yml up -d` | Lokale PostgreSQL mit logischer Replikation starten |
| `pnpm --filter @shinka/app start` | Entwicklungsserver; der QR-Code öffnet die App in Expo Go auf dem Telefon (noch ungeprüft) |

Migration und Datenbankprüfungen lokal:

```sh
export PGHOST=localhost PGUSER=shinka PGPASSWORD=shinka-local PGDATABASE=shinka
psql -v ON_ERROR_STOP=1 -f db/migrations/V1__initial_schema.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v1_invariants.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v1_sync.sql
```

Die Prüfungen laufen in einer Transaktion und hinterlassen keine Daten.

V1 wurde mit den Entscheidungen E9 bis E13 geändert, solange es noch nirgends ausgerollt war. Wer V1 lokal schon angewandt hat, legt die Datenbank neu an: `docker compose -f infra/docker-compose.yml down -v`, dann wieder `up -d`.

## Stand der Prüfung am 8. Dezember 2026

| Bereich | Ergebnis | Wo geprüft |
| --- | --- | --- |
| TypeScript | Lint ohne Befund, 6 Projekte ohne Typfehler, 488 Tests grün, darunter der feste Testsatz der Typerkennung mit 216 Sätzen | Lokal |
| Verträge | 19 Schemas und 5 Regeldateien aktuell, Parität Zod/Ajv, OpenAPI gültig | Lokal |
| Architekturregeln | 13 Regeln ohne Verstoß, alle 16 Proben schlagen an | Lokal |
| App | Typprüfung, Web-Build mit Metro, Darstellung in Headless Chrome mit allen sechs Lenses | Lokal; iOS, Android und Expo Go noch nicht |
| Datenbank | Migration V1, 8 Zusagen in `v1_invariants.sql` und 11 in `v1_sync.sql` | Lokal gegen PostgreSQL 16, in der CI gegen 17 |
| Java-Domäne | 61 JUnit-Tests grün | Lokal mit JDK 25, ohne Maven |
| Datenbankzugriff | 12 JUnit-Tests grün, davon 9 gegen PostgreSQL mit den echten Migrationen | Lokal gegen PostgreSQL 16, ohne Maven; in der CI gegen 17 |
| Aussagekraft der Tests | Absichtlich eingebaute Fehler werden alle erkannt: 4 im Schema, 5 in der Java-Logik, 4 im Datenbankzugriff | Lokal, einmalig |
| Muster in Schemas | JavaScript und Java urteilen über 1.078 Kombinationen gleich | Lokal, einmalig |
| CI-Workflow | actionlint und shellcheck ohne Befund | Lokal; noch nie auf GitHub gelaufen |
| Spring-Modul, Java-Parität, ArchUnit, Maven-Build | Noch nicht ausgeführt | Nur in der CI, weil die Arbeitsumgebung keinen Zugriff auf Maven Central hatte |

## Nächste Schritte

Roadmap-Schritt 1 ist umgesetzt, einschließlich der Entscheidungen E9 bis E13 (ADR 0011 bis 0015). Offen ist der erste CI-Lauf, der das Spring-Modul prüft. Es folgt Schritt 2: Konten, Anmeldung, Schreib-Endpunkt mit Transaktionen, Export und Löschung in der Spring Boot API. Details stehen in der [Bestandsaufnahme](docs/bestandsaufnahme.md).
