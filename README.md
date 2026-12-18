# SHINKA

Personal Productivity Universe: eine adaptive To-do- und Productivity-App für iOS, Android und Web. Produktkonzept, Architektur und Freigaben stehen im [Konzeptdokument](https://claude.ai/artifact/Wr3uVYXp1Vzz7TfKX9h7Tb), die Architekturentscheidungen in [docs/adr](docs/adr).

Dieser Stand umfasst das Fundament für das MVP (Projektstruktur, Domänenkern mit Typerkennung und Wiederholungsplanung, Verträge, Datenbankschema, Architekturtests), Roadmap-Schritt 2 (die API mit Konten, Anmeldung, Geräten, Upload, Export und Kontolöschung) und den ersten Teil von Schritt 3: Synchronisierung über PowerSync im Web, geprüft mit zwei Geräten ohne Netz (ADR 0018). iOS und Android, die verschlüsselte lokale Datenbank, die Anmeldung mit Supabase und die Screens folgen. Was davon tatsächlich läuft, was nur ein Gerüst ist und welche Risiken offen sind, steht in der [technischen Bestandsaufnahme](docs/bestandsaufnahme.md).

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `apps/app` | Expo-App für iOS, Android und Web mit Expo Router |
| `apps/api` | Backend: `shinka-domain` mit reiner Fachlogik, `shinka-persistence` mit Datenbankzugriff über JDBC, `shinka-app` mit Spring Boot für Endpunkte, Sicherheit und Wartungsaufgaben |
| `packages/core` | Domänenkern ohne UI: IDs, Ereignisse, XP, Wochenrhythmus, Konfliktregeln |
| `packages/lenses` | Lens-Katalog, eine Lens pro Ordner, mit versionierten Zod-Schemas und Signalen für die Typerkennung |
| `packages/srs` | Wiederholungsplanung nach FSRS für das Sprachmodul |
| `packages/ui` | Designsystem: Tokens der Welten Yoru, Asa und Sumi |
| `packages/sync` | Synchronisierung ohne Plattformbezug: lokales Schema, Schreiben mit Feldstempeln, Upload, Sync-Tokens, hybride Uhr |
| `contracts` | Erzeugte JSON Schemas, Beispiel-Nutzlasten, Regeldateien für Java, OpenAPI |
| `db/migrations`, `db/tests` | Flyway-Migrationen und SQL-Prüfungen ihrer Zusagen |
| `sync` | Sync Streams für PowerSync |
| `infra` | Docker Compose für die lokale Datenbank, Einrichtung der Quelldatenbank und Konfiguration für PowerSync, Test-Anmeldedienst |
| `e2e` | Test mit zwei Geräten im Browser, mit Video |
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
| `node e2e/two-devices.mjs` | Test mit zwei Geräten gegen laufende Dienste; Video nach `e2e/out/` |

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
| `SHINKA_WEB_ORIGINS` | Optional: Herkünfte der Web-App für CORS, durch Kommas getrennt, etwa `https://app.example.org`. Leer heißt: kein Browser darf die API aufrufen |

Die Integrationstests brauchen `SHINKA_TEST_JDBC_URL` (sowie `SHINKA_TEST_DB_USER` und `SHINKA_TEST_DB_PASSWORD`); ohne sie werden sie lokal übersprungen, in der CI schlagen sie fehl.

## Synchronisierung lokal ausprobieren

Die Synchronisierung braucht fünf Dienste: PostgreSQL mit logischer Replikation, die API, PowerSync, den Test-Anmeldedienst und die Web-App. Wie sie zusammen starten, zeigt der CI-Job `e2e` in `.github/workflows/ci.yml` Schritt für Schritt; dieser Ablauf ist geprüft. Wichtig dabei:

- `infra/powersync/source-setup.sql` läuft einmal nach dem ersten Start der API, wenn Flyway die Tabellen angelegt hat. Es braucht die Rolle für die Replikation: `psql -v replication_role=<rolle> -f infra/powersync/source-setup.sql`.
- PowerSync liest `infra/powersync/service.yaml` und `sync/sync-config.yaml` aus demselben Verzeichnis, Docker-Image `journeyapps/powersync-service:1.31.1`.
- Der Test-Anmeldedienst (`node infra/test-login/server.mjs`) ist nur für Entwicklung und Tests da. Die API zeigt dann mit `SHINKA_AUTH_JWKS_URI` und `SHINKA_AUTH_ISSUER` auf ihn, `SHINKA_SUPABASE_SECRET_KEY` gleicht `TEST_LOGIN_SECRET`.
- Die Web-App bekommt die Adressen beim Bauen: `EXPO_PUBLIC_SHINKA_API_URL`, `EXPO_PUBLIC_SHINKA_POWERSYNC_URL`, `EXPO_PUBLIC_SHINKA_TEST_LOGIN_URL`. Sie muss unter `localhost` oder HTTPS laufen. Die Testansicht liegt unter `/sync`.

## Stand der Prüfung am 18. Dezember 2026

„Lokal“ heißt in der Arbeitsumgebung ausgeführt, „CI“ auf GitHub Actions. Den Verlauf seit dem ersten CI-Lauf am 15. Dezember 2026 beschreibt die [Bestandsaufnahme](docs/bestandsaufnahme.md), Abschnitte 17 und 18. Die Zahlen der CI stammen aus den Hinweisen der Läufe für Pull Request #2.

| Bereich | Ergebnis | Wo geprüft |
| --- | --- | --- |
| TypeScript | Lint ohne Befund, keine Typfehler, 26 Testdateien mit 521 Tests grün, darunter der feste Testsatz der Typerkennung und 27 Tests für `@shinka/sync` | Lokal und CI |
| Verträge | 25 Vertragsdateien aktuell, Parität Zod/Ajv, OpenAPI gültig | Lokal und CI |
| Architekturregeln | 14 Regeln ohne Verstoß, alle 18 Proben schlagen an | Lokal und CI |
| Sync-Konfiguration | Vom Compiler von PowerSync (0.45.3) ohne Fehler übersetzt; Tabellen, Kontofilter und Publikation stimmen überein | Lokal und CI |
| App | Typprüfung und Web-Build; Testansicht `/sync` im Browser mit zwei Geräten | Lokal und CI; iOS, Android und Expo Go noch nicht |
| Datenbank | Migration V1 und die drei SQL-Prüfungen | Lokal gegen PostgreSQL 16, in der CI gegen 17 |
| Backend | Domäne 91, Datenbankzugriff 31 und Spring-Anwendung 161 Testfälle grün, keiner übersprungen; neu ist `CorsTest` mit 3 Tests | Spring nur in der CI; Domäne und Datenbankzugriff auch lokal ohne Maven |
| Zwei Geräte offline | Alle Schritte bestanden: Abgleich, Änderungen ohne Netz, Zusammenführen verschiedener Felder, Konflikt im selben Feld nach Feldstempel, Kontowechsel | CI gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1; lokal gegen eine vorläufige Nachbildung der API |
| Aussagekraft des Tests mit zwei Geräten | Erkennt einen Server, der nach Ankunft statt nach Feldstempel entscheidet, und einen Stream ohne Kontofilter | Lokal, einmalig |
| CI-Workflow | actionlint mit shellcheck ohne Befund; auf GitHub alle vier Jobs grün | Lokal und CI |

## Nächste Schritte

Roadmap-Schritt 2 ist abgeschlossen und mit Pull Request #1 in `main`. Schritt 3, Teil 1 ist mit Pull Request #2 in `main`: Synchronisierung über PowerSync im Web, geprüft mit zwei Geräten ohne Netz (ADR 0018, freigegeben als E15). Teil 2 bringt iOS und Android mit verschlüsselter lokaler Datenbank, das vollständige Abmelden nach ADR 0012, die Anmeldung mit Supabase und PowerSync Cloud. Details stehen in der [Bestandsaufnahme](docs/bestandsaufnahme.md), Abschnitt 18.
