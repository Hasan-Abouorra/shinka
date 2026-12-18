# SHINKA

Personal Productivity Universe: eine adaptive To-do- und Productivity-App für iOS, Android und Web. Produktkonzept, Architektur und Freigaben stehen im [Konzeptdokument](https://claude.ai/artifact/Wr3uVYXp1Vzz7TfKX9h7Tb), die Architekturentscheidungen in [docs/adr](docs/adr).

Dieser Stand umfasst das Fundament für das MVP (Projektstruktur, Domänenkern mit Typerkennung und Wiederholungsplanung, Verträge, Datenbankschema, Architekturtests) und Roadmap-Schritt 2: die API mit Konten, Anmeldung, Geräten, Upload, Export und Kontolöschung. Screens und Synchronisierung in der App folgen mit Schritt 3. Was davon tatsächlich läuft, was nur ein Gerüst ist und welche Risiken offen sind, steht in der [technischen Bestandsaufnahme](docs/bestandsaufnahme.md).

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `apps/app` | Expo-App für iOS, Android und Web mit Expo Router |
| `apps/api` | Backend: `shinka-domain` mit reiner Fachlogik, `shinka-persistence` mit Datenbankzugriff über JDBC, `shinka-app` mit Spring Boot für Endpunkte, Sicherheit und Wartungsaufgaben |
| `packages/core` | Domänenkern ohne UI: IDs, Ereignisse, XP, Wochenrhythmus, Konfliktregeln |
| `packages/lenses` | Lens-Katalog, eine Lens pro Ordner, mit versionierten Zod-Schemas und Signalen für die Typerkennung |
| `packages/srs` | Wiederholungsplanung nach FSRS für das Sprachmodul |
| `packages/ui` | Designsystem: Tokens der Welten Yoru, Asa und Sumi |
| `contracts` | Erzeugte JSON Schemas, Beispiel-Nutzlasten, Regeldateien für Java, OpenAPI |
| `db/migrations`, `db/tests` | Flyway-Migrationen und SQL-Prüfungen ihrer Zusagen |
| `sync` | Sync Streams für PowerSync, ab Roadmap-Schritt 3 |
| `infra` | Docker Compose für die lokale Datenbank |
| `docs/adr` | Architekturentscheidungen |
| `tools` | Selbstprobe der Architekturregeln, Erzeugen des Schlüssels für Sync-Tokens |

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
psql -v ON_ERROR_STOP=1 -f db/tests/v1_accounts.sql
```

Die Prüfungen laufen in einer Transaktion und hinterlassen keine Daten.

V1 wurde mit den Entscheidungen E9 bis E13 geändert, solange es noch nirgends ausgerollt war. Wer V1 lokal schon angewandt hat, legt die Datenbank neu an: `docker compose -f infra/docker-compose.yml down -v`, dann wieder `up -d`.

## Umgebung der API

Die API startet nur, wenn diese Variablen gesetzt sind. Geheimnisse gehören in die Umgebung, nie in Dateien.

| Variable | Bedeutung |
| --- | --- |
| `SHINKA_DB_URL`, `SHINKA_DB_USER`, `SHINKA_DB_PASSWORD` | PostgreSQL; Flyway migriert beim Start |
| `SHINKA_AUTH_JWKS_URI`, `SHINKA_AUTH_ISSUER` | Supabase Auth, etwa `https://<projekt>.supabase.co/auth/v1/.well-known/jwks.json` und `https://<projekt>.supabase.co/auth/v1` |
| `SHINKA_AUTH_AUDIENCE`, `SHINKA_AUTH_ALGORITHMS` | Optional, Standard `authenticated` und `ES256,RS256` |
| `SHINKA_SUPABASE_SECRET_KEY` | Secret Key (`sb_secret_…`) für die Admin-API: Konto nur für bekannte Nutzer, Löschung beim Anmeldedienst |
| `SHINKA_SYNC_AUDIENCE`, `SHINKA_SYNC_ISSUER` | URL der PowerSync-Instanz und öffentliche URL der API |
| `SHINKA_SYNC_SIGNING_KEY` | Privater Schlüssel für Sync-Tokens; erzeugen mit `node tools/generate-sync-key.mjs` |
| `SHINKA_SYNC_ADDITIONAL_PUBLIC_KEYS`, `SHINKA_SYNC_TOKEN_LIFETIME` | Optional: weitere öffentliche Schlüssel beim Wechsel, Gültigkeit (Standard 15 Minuten) |
| `SHINKA_MAINTENANCE_CRON` | Optional: Takt der Wartungsaufgaben (Standard alle 15 Minuten, `-` schaltet sie ab). Kontolöschungen laufen sofort; die Wartung wiederholt nur gescheiterte |

Die Integrationstests brauchen `SHINKA_TEST_JDBC_URL` (sowie `SHINKA_TEST_DB_USER` und `SHINKA_TEST_DB_PASSWORD`); ohne sie werden sie lokal übersprungen, in der CI schlagen sie fehl.

## Stand der Prüfung am 15. Dezember 2026

„Lokal“ heißt in der Arbeitsumgebung ausgeführt, „CI“ auf GitHub Actions. Der erste CI-Lauf war am 15. Dezember 2026 für Pull Request #1 (Commit `0bcc678`) vollständig grün, mit JDK 25.0.5, Spring Boot 4.2.0 und PostgreSQL 17.12.

| Bereich | Ergebnis | Wo geprüft |
| --- | --- | --- |
| TypeScript | Lint ohne Befund, keine Typfehler, 494 Tests grün, darunter der feste Testsatz der Typerkennung mit 216 Sätzen | Lokal und CI |
| Verträge | 19 Schemas, 5 Regeldateien und der OpenAPI-Vertrag als JSON aktuell, Parität Zod/Ajv, OpenAPI gültig | Lokal und CI |
| Architekturregeln | 13 Regeln ohne Verstoß, alle 16 Proben schlagen an | Lokal und CI |
| App | Typprüfung und Web-Build; die Darstellung zuletzt am 8. Dezember mit allen sechs Lenses | Lokal und CI, die Darstellung nur lokal; iOS, Android und Expo Go noch nicht |
| Datenbank | Migration V1, 8 Zusagen in `v1_invariants.sql`, 14 in `v1_sync.sql`, 3 in `v1_accounts.sql` | Lokal gegen PostgreSQL 16, in der CI gegen 17.12 |
| Java-Domäne | 91 JUnit-Tests grün | Lokal mit JDK 25 ohne Maven, in der CI mit Maven |
| Datenbankzugriff | 31 JUnit-Tests grün, davon 28 gegen PostgreSQL mit den echten Migrationen, darunter gleichzeitige Verbindungen, festgeschriebene Löschläufe mit Fehlern, Abbruch und hängendem Lauf | Lokal gegen PostgreSQL 16 ohne Maven, in der CI mit Maven gegen 17.12 |
| Spring-Anwendung | Lokal nur gegen nachgebildete Schnittstellen übersetzt, der Supabase-Adapter mit 5 Tests über echtes HTTP grün; in der CI der echte Maven-Build mit Spring Boot 4.2.0 ohne Fehler | Lokal und CI |
| Spring-Anwendung im Betrieb | 46 Testmethoden, ausgeführt als 158 Testfälle, keiner übersprungen: 26 über echtes HTTP gegen PostgreSQL mit Flyway, dazu ArchUnit, Schema-Parität, Vertragstest und Token-Signatur | Nur CI, grün seit dem 15. Dezember 2026 |
| Aussagekraft der Tests | Alle absichtlich eingebauten Fehler mit Wirkung werden erkannt, zuletzt 7 in der Reservierung gleichzeitiger Löschläufe, davor 5 in der endgültigen Kontolöschung, 3 in der 180-Tage-Regel, 2 in den Konten, 4 im Supabase-Adapter und einer in der Kaskade | Lokal, einmalig |
| CI-Workflow | actionlint mit shellcheck ohne Befund; auf GitHub alle drei Jobs grün, für `main` und für Pull Request #1 | Lokal und CI |

## Nächste Schritte

Roadmap-Schritt 2 ist abgeschlossen: Die CI lief am 15. Dezember 2026 vollständig grün, mit dem echten Maven-Build und allen Spring-Tests, keiner übersprungen. ADR 0017 ist mit Festlegungen freigegeben (E14), gleichzeitige Löschläufe sind seit dem Nachtrag vom 13. Dezember abgesichert. Nach `main` kommt der Stand mit Pull Request #1. Danach folgt Schritt 3: Synchronisierung in der App mit PowerSync und den lokalen Regeln aus ADR 0012. Details stehen in der [Bestandsaufnahme](docs/bestandsaufnahme.md).
