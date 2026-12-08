# SHINKA

Personal Productivity Universe: eine adaptive To-do- und Productivity-App für iOS, Android und Web. Produktkonzept, Architektur und Freigaben stehen im [Konzeptdokument](https://claude.ai/artifact/Wr3uVYXp1Vzz7TfKX9h7Tb), die Architekturentscheidungen in [docs/adr](docs/adr).

Dieser Stand ist das Fundament für das MVP: Projektstruktur, Domänenkern, Verträge, Datenbankschema, Backend-Grundgerüst und Architekturtests. Screens und Synchronisierung folgen der Roadmap.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `apps/app` | Expo-App für iOS, Android und Web mit Expo Router |
| `apps/api` | Spring Boot: `shinka-domain` mit reiner Fachlogik, `shinka-app` mit Web, Sicherheit und Datenbank |
| `packages/core` | Domänenkern ohne UI: IDs, Ereignisse, XP, Wochenrhythmus, Konfliktregeln |
| `packages/lenses` | Lens-Katalog, eine Lens pro Ordner, mit versionierten Zod-Schemas |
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

Migration und Datenbankprüfungen lokal:

```sh
export PGHOST=localhost PGUSER=shinka PGPASSWORD=shinka-local PGDATABASE=shinka
psql -v ON_ERROR_STOP=1 -f db/migrations/V1__initial_schema.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v1_invariants.sql
```

Die Prüfungen laufen in einer Transaktion und hinterlassen keine Daten.

## Stand der Prüfung am 8. Dezember 2026

| Bereich | Ergebnis | Wo geprüft |
| --- | --- | --- |
| TypeScript | Lint ohne Befund, 5 Projekte ohne Typfehler, 182 Tests grün, Verträge aktuell, OpenAPI gültig | Lokal |
| Architekturregeln | 12 Regeln ohne Verstoß, alle 14 Proben schlagen an | Lokal |
| App | Typprüfung, Web-Build mit Metro, Darstellung in Headless Chrome | Lokal; iOS- und Android-Builds noch nicht |
| Datenbank | Migration V1 und alle Zusagen | Lokal gegen PostgreSQL 16, in der CI gegen 17 |
| Java-Domäne | 21 JUnit-Tests grün | Lokal mit JDK 25, ohne Maven |
| Muster in Schemas | Alle exportierten Muster urteilen in JavaScript und Java über 154 Zeichenketten gleich | Lokal, einmalig |
| Spring-Modul, Java-Parität, ArchUnit, Maven-Build | Noch nicht ausgeführt | Nur in der CI, weil die Arbeitsumgebung keinen Zugriff auf Maven Central hatte |

## Nächste Schritte

Roadmap-Schritt 1 ist bis auf Typerkennung und FSRS umgesetzt; beide kommen als Nächstes in den Kern, jeweils mit Tests. Danach folgt Schritt 2: Konten, Anmeldung, Schreib-Endpunkt, Export und Löschung in der Spring Boot API.
