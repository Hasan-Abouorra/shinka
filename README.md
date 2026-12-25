# SHINKA

Personal Productivity Universe: eine adaptive To-do- und Productivity-App für iOS, Android und Web. Produktkonzept, Architektur und Freigaben stehen im [Konzeptdokument](https://claude.ai/artifact/Wr3uVYXp1Vzz7TfKX9h7Tb), die Architekturentscheidungen in [docs/adr](docs/adr).

Dieser Stand umfasst das Fundament für das MVP (Projektstruktur, Domänenkern mit Typerkennung und Wiederholungsplanung, Verträge, Datenbankschema, Architekturtests), Roadmap-Schritt 2 (die API mit Konten, Anmeldung, Geräten, Upload, Export und Kontolöschung) und Roadmap-Schritt 3. Teil 1 bringt die Synchronisierung über PowerSync im Web, geprüft mit zwei Geräten ohne Netz (ADR 0018). Teil 2 bringt das Abmelden nach ADR 0012 mit Rettungspaket, iOS und Android mit SQLCipher und die Anmeldung per E-Mail-Code über Supabase (ADR 0019). Von Roadmap-Schritt 4 ist Teil 1 umgesetzt: die ersten Screens mit Quest-Liste, Schnellerfassung mit Typerkennung, Details und Abhaken mit XP (ADR 0020). Teil 2 bringt das Board mit den Status aus Migration V2, die Desktop-Ansicht mit Seitenleiste und Liste neben den Details, Tastenkürzel und die Befehlspalette (ADR 0021). Von Roadmap-Schritt 5 bringt Teil 1 die Fitness-Lens: Übungsplan, Stepper für Gewicht und Wiederholungen, Sätze je Einheit mit „Letztes Mal“, Volumen und Bestleistungen, einen Pausentimer ohne Netz und den Trainingsmodus, in dem der Bildschirm an bleibt (ADR 0022). Teil 2 bringt die Dev-Lens mit Branch, PR, Umgebung und Story Points, Schritten, Bugs und Aktivitäts-Heatmap sowie die Fokus-Session für jede Quest (ADR 0023). Von Roadmap-Schritt 6 bringt Teil 1 die Sprach-Lens: frei angelegte Sprachen mit Vorlage und täglicher Quest, Einträge mit Tags, Karteikarte und Eintippen mit Wiederholung nach FSRS, Tagesziel mit Bonusrunde, Prognose und Wortschatz sowie den Export der Vokabeln als CSV über die API (ADR 0024). Teil 2 bringt die Wissens-Lens: Forschungsfrage und Teilfragen, Quellen mit Lesefortschritt in Seiten oder Prozent, Erkenntnisse mit Stelle und Tags, eine Zeitleiste und Verknüpfungen zwischen Erkenntnissen, Teilfragen und Zeitleiste (ADR 0025). Teil 3 bringt in der Sprach-Lens eine Leiste der Übungsformen mit Lückentext, Hören, Multiple Choice und Zuordnen und den Import der Vokabeln aus CSV mit Vorschau (ADR 0026). Von Roadmap-Schritt 7 bringt Teil 1 Home mit Tagesepisode: Episodennummer und Episodentitel, Hauptquest und Nebenquests, Wochenrhythmus mit Rasttag und Serie, Balance der Woche und nächste Termine, in einer, zwei oder drei Spalten (ADR 0027). Teil 2 bringt das Raster auf dem Desktop mit drei Größen je Widget, das sich verschieben, vergrößern und ausblenden lässt, dazu Abhaken und die Tastenkürzel J/K, X und F auf Home (ADR 0028). Von Roadmap-Schritt 8, Version 1, bringt Teil 1 Progress: ein Statusfenster mit Klasse, Titel, Gesamtstufe und einem Radar im Vergleich zu vor vier Wochen, die fünf Stats, XP pro Woche über zwölf Wochen und sechs Erfolge (ADR 0029). Teil 2 bringt das Profil: Name, die Welten Yoru, Asa und Sumi, die Intensität der Gamification mit „Aus“ ohne XP und Stufen, das Wochenziel und das Abmelden (ADR 0030). Teil 3 bringt Konto und Daten: den Stand des Abgleichs, die eigenen Geräte mit Plattform, den Export als JSON und CSV und das Löschen des Kontos mit vorherigem Angebot, die Daten zu sichern (ADR 0031). Teil 4 bringt Explore: eine Wissenskarte aus den eigenen Themen, deren Sterne nach aktiven Tagen leuchten und über gemeinsame Tags verbunden sind, dazu Lernpfade, eine Leseliste und Sammlungen, alles aus vorhandenen Daten (ADR 0032). Was davon tatsächlich läuft, was nur ein Gerüst ist und welche Risiken offen sind, steht in der [technischen Bestandsaufnahme](docs/bestandsaufnahme.md).

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `apps/app` | Expo-App für iOS, Android und Web mit Expo Router; Dateien mit `.web.ts` gelten nur im Browser |
| `apps/api` | Backend: `shinka-domain` mit reiner Fachlogik, `shinka-persistence` mit Datenbankzugriff über JDBC, `shinka-app` mit Spring Boot für Endpunkte, Sicherheit und Wartungsaufgaben |
| `packages/core` | Domänenkern ohne UI: IDs, Ereignisse, XP, Wochenrhythmus, Konfliktregeln |
| `packages/lenses` | Lens-Katalog, eine Lens pro Ordner, mit versionierten Zod-Schemas und Signalen für die Typerkennung |
| `packages/srs` | Wiederholungsplanung nach FSRS für das Sprachmodul |
| `packages/ui` | Designsystem: Tokens der Welten Yoru, Asa und Sumi |
| `packages/sync` | Synchronisierung ohne Plattformbezug: lokales Schema, Schreiben mit Feldstempeln, Upload, Sync-Tokens, hybride Uhr |
| `contracts` | Erzeugte JSON Schemas, Beispiel-Nutzlasten, Regeldateien für Java, OpenAPI |
| `db/migrations`, `db/tests` | Flyway-Migrationen und SQL-Prüfungen ihrer Zusagen |
| `sync` | Sync Streams für PowerSync |
| `infra` | Docker Compose für die lokale Datenbank, Einrichtung der Quelldatenbank und Konfiguration für PowerSync, Test-Anmeldedienst samt Nachbildung der E-Mail-Code-Anmeldung von Supabase |
| `e2e` | Browser-Tests mit zwei Geräten und Video; `e2e/android` für den Emulator |
| `docs/betrieb` | Einrichtung von Supabase und PowerSync Cloud |
| `docs/adr` | Architekturentscheidungen |
| `tools` | Selbstprobe der Architekturregeln, Erzeugen des Schlüssels für Sync-Tokens |

## Voraussetzungen

- Node.js 22 (`.nvmrc`) und pnpm 10.28 über Corepack: `corepack enable`
- JDK 25 und Maven 3.9 für das Backend
- Docker für die lokale Datenbank
- Für einen Entwicklungsbau der App: Android Studio mit Android SDK, für iOS ein Mac mit Xcode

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
| `pnpm --filter @shinka/app exec expo run:android` | Entwicklungsbau auf Android; Expo Go reicht wegen SQLCipher nicht mehr (für iOS: `run:ios` auf einem Mac) |
| `node e2e/two-devices.mjs`, `node e2e/sign-out.mjs`, `node e2e/email-sign-in.mjs`, `node e2e/quests.mjs`, `node e2e/board.mjs`, `node e2e/fitness.mjs`, `node e2e/dev.mjs`, `node e2e/language.mjs`, `node e2e/knowledge.mjs`, `node e2e/language-exercises.mjs` | Browser-Tests gegen laufende Dienste; Video und Bericht nach `e2e/out/` |

Migration und Datenbankprüfungen lokal:

```sh
export PGHOST=localhost PGUSER=shinka PGPASSWORD=shinka-local PGDATABASE=shinka
psql -v ON_ERROR_STOP=1 -f db/migrations/V1__initial_schema.sql
psql -v ON_ERROR_STOP=1 -f db/migrations/V2__quest_status_board.sql
psql -v ON_ERROR_STOP=1 -f db/migrations/V3__language_module.sql
psql -v ON_ERROR_STOP=1 -f db/migrations/V4__knowledge_lens.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v1_invariants.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v1_sync.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v1_accounts.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v2_board.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v3_language.sql
psql -v ON_ERROR_STOP=1 -f db/tests/v4_knowledge.sql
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

## Umgebung der App

| Variable | Bedeutung |
| --- | --- |
| `EXPO_PUBLIC_SHINKA_API_URL`, `EXPO_PUBLIC_SHINKA_POWERSYNC_URL` | Adressen von API und PowerSync; ohne sie bleibt die Synchronisierung aus |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase-Projekt und sein öffentlicher Schlüssel (`sb_publishable_…`) für die Anmeldung per E-Mail-Code |
| `EXPO_PUBLIC_SHINKA_TEST_LOGIN_URL` | Nur Entwicklung und CI: Test-Anmeldedienst |
| `SHINKA_TEST_BUILD=1` | Nur beim Bauen für den Emulator in der CI: erlaubt unverschlüsselten Verkehr zu `10.0.2.2` |

Wie Supabase und PowerSync Cloud eingerichtet werden, steht in [docs/betrieb/cloud-einrichtung.md](docs/betrieb/cloud-einrichtung.md).

## Synchronisierung lokal ausprobieren

Die Synchronisierung braucht fünf Dienste: PostgreSQL mit logischer Replikation, die API, PowerSync, den Test-Anmeldedienst und die Web-App. Wie sie zusammen starten, zeigt der CI-Job `e2e` in `.github/workflows/ci.yml` Schritt für Schritt; dieser Ablauf ist geprüft. Wichtig dabei:

- `infra/powersync/source-setup.sql` läuft einmal nach dem ersten Start der API, wenn Flyway die Tabellen angelegt hat. Es braucht die Rolle für die Replikation: `psql -v replication_role=<rolle> -f infra/powersync/source-setup.sql`.
- PowerSync liest `infra/powersync/service.yaml` und `sync/sync-config.yaml` aus demselben Verzeichnis, Docker-Image `journeyapps/powersync-service:1.31.1`.
- Der Test-Anmeldedienst (`node infra/test-login/server.mjs`) ist nur für Entwicklung und Tests da. Die API zeigt dann mit `SHINKA_AUTH_JWKS_URI` und `SHINKA_AUTH_ISSUER` auf ihn, `SHINKA_SUPABASE_SECRET_KEY` gleicht `TEST_LOGIN_SECRET`.
- Die Web-App bekommt die Adressen beim Bauen: `EXPO_PUBLIC_SHINKA_API_URL`, `EXPO_PUBLIC_SHINKA_POWERSYNC_URL`, `EXPO_PUBLIC_SHINKA_TEST_LOGIN_URL`. Sie muss unter `localhost` oder HTTPS laufen. Die App beginnt unter `/` mit Anmeldung, Home und Quests; die Testansicht liegt unter `/sync`.
- Für die Anmeldung per E-Mail-Code ohne Supabase-Projekt zeigt `EXPO_PUBLIC_SUPABASE_URL` auf den Test-Anmeldedienst, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ist dann beliebig. Den Code liefert `GET <Test-Anmeldedienst>/test/codes/<adresse>` statt einer E-Mail.

## Stand der Prüfung am 25. Dezember 2026

„Lokal“ heißt in der Arbeitsumgebung ausgeführt, „CI“ auf GitHub Actions. Den Verlauf seit dem ersten CI-Lauf am 15. Dezember 2026 beschreibt die [Bestandsaufnahme](docs/bestandsaufnahme.md), Abschnitte 17 bis 31. Die Zahlen der CI stammen aus dem Lauf für Pull Request #15 (51698334281), in dem alle sechs Jobs im ersten Lauf grün waren.

| Bereich | Ergebnis | Wo geprüft |
| --- | --- | --- |
| TypeScript | Lint ohne Befund, keine Typfehler, 53 Testdateien mit 937 Tests grün, darunter der feste Testsatz der Typerkennung, 341 Tests für die Lenses, 87 für den Kern, 49 für `@shinka/srs`, 56 für `@shinka/sync` und 159 für die App | Lokal und CI |
| Verträge | 34 Vertragsdateien aktuell, Parität Zod/Ajv auch für `event.rhythm.rest_day_set.v1` ohne fachlichen Schlüssel, OpenAPI gültig mit dem Pfad für den Vokabel-Export | Lokal und CI; die Parität mit dem Java-Validator nur in der CI |
| Architekturregeln | 14 Regeln ohne Verstoß, alle 18 Proben schlagen an | Lokal und CI |
| Sync-Konfiguration | Vom Compiler von PowerSync (0.45.3) ohne Fehler übersetzt; Tabellen, Kontofilter und Publikation stimmen überein | Lokal und CI |
| App im Web | Typprüfung und Web-Build; Anmeldung, Home, Quest-Liste, Board, Schnellerfassung und Details; auf dem Desktop Seitenleiste, geteilte Ansicht, Tastenkürzel und Befehlspalette; die Fitness-Lens mit Pausentimer; die Dev-Lens und die Fokus-Session; die Sprach-Lens mit Übungsformen und Import aus CSV; die Wissens-Lens; Home mit Tagesepisode, Wochenrhythmus und Rasttag, dem Raster mit drei Größen auf dem Desktop, Abhaken und Tastenkürzeln; Progress mit Radar, Verlauf und Erfolgen; das Profil mit Name, Welt, Intensität und Wochenziel, Stand des Abgleichs, Geräten, Export und Kontolöschung; Testansicht `/sync`; fünfzehn Browser-Tests | Lokal und CI |
| App auf Android | Release-Bau für den Emulator (APK 44 MB), SQLCipher in der nativen Bibliothek nachgewiesen. Im Emulator mit Android 11: Anmeldung, Datei auf dem Gerät nicht als SQLite lesbar, Quest beim Server, Schnellerfassung und Abhaken mit erledigter Quest und XP-Ereignis beim Server, Status „Aktiv“ aus den Details des Boards beim Server, Fitness-Lens mit Trainingsmodus und zwei Sätzen, Pause bis zum Ende mit Berechtigung zum Vibrieren, Sätze und Ereignisse beim Server, Dev-Lens mit Schritt, Bug und kurzer Fokus-Session, Schritt, Ereignis und Bug beim Server, Sprach-Lens mit Sprache aus der Schnellerfassung, einem Eintrag und einer bewerteten Karte, Sprache, tägliche Quest, Karten, Bewertung und Ereignis beim Server, Wissens-Lens mit Quelle aus der Schnellerfassung, Teilfrage, zehn gelesenen Seiten und einer Erkenntnis, Quelle, Erkenntnis mit Tag, Verknüpfung und Ereignis beim Server, Quest eines zweiten Geräts angekommen, nach dem Abmelden keine Datenbankdatei und kein Wert der App mehr. Teil 3: dazu Hören mit einer falschen Antwort und die Bewertung per Hören samt Ereignis beim Server. Schritt 7: Home mit Episode und Stufen, ein Rasttag und sein Ereignis ohne Schlüssel beim Server, eine auf Home erfasste und abgehakte Quest samt Ereignis beim Server. Schritt 8: Progress mit dem Radar, das Profil mit dem Wochenziel, dem Stand des Abgleichs und „Android · dieses Gerät“, dazu die Zeile mit `android` in `devices` beim Server | Nur CI; hier gibt es kein Android SDK. Für Pull Request #15 im ersten Lauf grün; für Pull Request #14 im dritten Versuch, vorher rot wegen eines fehlenden Scrollens im neuen Schritt und wegen der Uhrzeit beim Schritt „Hören“ (Bestandsaufnahme, Abschnitt 30) |
| App auf iOS | Nur über die gemeinsame Typprüfung | Weder lokal noch in der CI gebaut |
| Datenbank | Migrationen V1 bis V6 mit den acht SQL-Prüfungen; V6 legt Welt, Intensität und Wochenziel in `profiles` an | Lokal gegen PostgreSQL 16, in der CI gegen 17 |
| Backend | Domäne 95, Datenbankzugriff 33 und Spring-Anwendung 239 Testfälle grün, keiner übersprungen | Spring nur in der CI; Domäne und Datenbankzugriff auch lokal mit JUnit ohne Maven |
| Zwei Geräte offline | Alle Schritte bestanden: Abgleich, Änderungen ohne Netz, Zusammenführen verschiedener Felder, Konflikt im selben Feld nach Feldstempel, Kontowechsel | CI gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1; lokal gegen eine vorläufige Nachbildung der API |
| Abmelden und Rettungspaket | Alle Schritte bestanden: Rückfrage vor dem Abmelden, Sichern als Datei, danach nichts mehr im Browser, neue Geräte-ID, Abmeldung durch den Server mit Rettungspaket, Übernehmen nach erneuter Anmeldung | CI gegen die echte API; lokal gegen die Nachbildung |
| Anmeldung per E-Mail-Code | Alle Schritte bestanden: falscher Code abgelehnt, zwei Geräte im selben Konto, beim Abmelden endet die Sitzung beim Anmeldedienst, das andere Gerät bleibt angemeldet | CI gegen die echte API; in beiden Fällen gegen die Nachbildung von Supabase Auth im Test-Anmeldedienst, nicht gegen Supabase selbst |
| Quest-Liste und Schnellerfassung | Alle 9 Schritte bestanden: Typerkennung mit Sätzen, Sprach-Quest als allgemeine, Lernen aus einer Korrektur auf beiden Geräten, Abhaken mit XP und nächstem Termin, Termin und Priorität in den Details, Löschen auf beiden Geräten | CI gegen die echte API; lokal gegen die Nachbildung |
| Board, Desktop und Befehlspalette | Alle 9 Schritte bestanden, mit Desktop und Smartphone: Anlegen über Strg+K, Auswahl mit J, Ziehen nach Aktiv, Review aus den Details des anderen Geräts, „Fertig“ hakt ab, kein doppeltes XP nach erneutem Abhaken, Suche in der Palette, X und Tagesfortschritt | CI gegen die echte API; lokal gegen die Nachbildung |
| Dev-Lens und Fokus-Session | Alle 11 Schritte bestanden, mit Smartphone und Desktop: Branch aus der Schnellerfassung; ohne Netz Schritte mit XP nur beim ersten Haken, ein Bug mit P1 und Schritten zum Nachstellen, PR-Link, Umgebung und Story Points mit abgelehnter Eingabe; Spalten auf dem Desktop, Tabs auf dem Smartphone; Fokus mit Pause, weiterlaufend beim Wechsel der Quest, 1 Minute festgehalten; F auf dem Desktop; wiederkehrende Dev-Quest beginnt nach dem Termin offen; Story Points der Woche, 80 XP und 6 Aktivitäten | CI gegen die echte API; lokal gegen die Nachbildung |
| Sprach-Lens mit FSRS | Alle 11 Schritte bestanden, mit Smartphone und Desktop: Spanisch aus der Schnellerfassung über das vorausgefüllte Formular, drei Einträge mit Tags, tägliche Quest nur über das Pensum abhakbar, Rückrichtung nach einer Bewertung von gestern, „arbol“ ohne Akzent richtig, dieselbe Karte ohne Netz auf zwei Geräten bewertet und beide Bewertungen beim Server, Tagesziel hakt die Quest ab, XP auf dem anderen Gerät, Bonusrunde, CSV | CI gegen die echte API; lokal gegen die Nachbildung |
| Wissens-Lens | Alle 10 Schritte bestanden, mit Smartphone und Desktop: Quest samt Quelle aus der Schnellerfassung, Teilfragen ohne XP, Seiten und Prozent, „liest du gerade“, Zeitleiste nach Jahr, Tabs und Spalten, je eine Erkenntnis ohne Netz auf beiden Geräten mit je 15 XP, Verknüpfungen auf beiden Seiten, Quelle mit Erkenntnis bleibt, entfernte Teilfrage samt Löschvermerken beim Server, gelöschte Erkenntnis behält ihre XP | CI gegen die echte API; lokal gegen die Nachbildung |
| Übungsformen und Import aus CSV | Alle 10 Schritte bestanden, mit Smartphone und Desktop: Import mit Vorschau (6 neu, 1 doppelt, 1 in anderer Sprache, Hinweis auf Zeile 10), derselbe Import noch einmal legt nichts an, Lückentext aus dem Beispielsatz, Hören mit der Stimme des Browsers auf Spanisch, Multiple Choice mit zurückgestellter Karte, Zuordnen mit falschem Paar, Tagesziel durch Wiedererkennen, beim Server zwei Bewertungen mit ihren Methoden und vier Ereignisse mit Schlüssel, 18 XP auf dem anderen Gerät | CI gegen die echte API; lokal gegen die Nachbildung |
| Home mit Tagesepisode | Alle 8 Schritte bestanden, mit Smartphone und Desktop: erste Episode „Ein freier Tag“, eine Spalte auf dem Smartphone und drei auf dem Desktop; vier Quests aus dem Plus auf Home als Hauptquest, Nebenquest und Termine samt Episodentitel; Öffnen auf beiden Geräten; Abhaken macht den Tag aktiv und bringt 10 XP in die Balance, der Titel bleibt; Rasttag eintragen und auf dem anderen Gerät zurücknehmen, beim Server zwei Ereignisse ohne Schlüssel; Rasttag ohne Netz; die Vorwoche zählt für Episode und Serie, nicht für die Balance | CI gegen die echte API; lokal gegen die Nachbildung |
| Raster, Abhaken und Tastenkürzel auf Home | Alle 9 Schritte bestanden, mit Desktop und Smartphone: Raster aus drei Spalten mit Größen, Anpassen nur auf dem Desktop; Abhaken auf Home mit Ereignis beim Server; J, K, X und F; Verschieben, Größe und Ausblenden beim Server, nach dem Neuladen und auf dem Smartphone; Einblenden auf dem Smartphone; „Standard wiederherstellen“ setzt das Raster beim Server auf `NULL` | CI gegen die echte API; lokal gegen die Nachbildung |
| Progress | Alle 6 Schritte bestanden, mit Smartphone und Desktop: ein neues Konto auf Stufe 1, eine Spalte auf dem Smartphone und zwei auf dem Desktop; zwölf Wochen Vorgeschichte über einen Upload als drittes Gerät ergeben Stufen, Radar, Klasse „Glyphenweber“, Titel „Der Beständige“, den Vergleich „−7 %“ und drei von sechs Erfolgen; Auswahl eines Bereichs und eines Erfolgs nur auf dem Gerät, auf dem getippt wurde; eine auf Home abgehakte Quest zählt sofort auf beiden Geräten | CI gegen die echte API; lokal gegen die Nachbildung |
| Profil | Alle 6 Schritte bestanden, mit Desktop und Smartphone: Standardwerte, Abmelden im Profil statt auf Home; Name und Wochenziel auf beiden Geräten und beim Server, Home mit drei Tagen als Ziel; „Aus“ blendet auf dem anderen Gerät XP und Stufen aus, Progress zählt aktive Tage ohne Radar; „Dezent“ bringt sie zurück; Asa im Browser nach dem Neuladen, auf dem anderen Gerät mit Hinweis und „Jetzt wechseln“; nach dem Abmelden keine Welt mehr im Browser | CI gegen die echte API; lokal gegen die Nachbildung |
| Konto und Daten | Alle 7 Schritte bestanden, mit Desktop und Smartphone: Stand des Abgleichs, beide Geräte als Browser, dieses zuerst, beide mit Zeile in `devices` beim Server; ohne Netz nennt das Profil die wartende Änderung und dass sie im Export fehlt, ohne Netz kein Export; Export als JSON mit dem Wochenziel von B und als CSV mit Byte-Reihenfolge-Marke, benannt nach dem heutigen Tag; ein entferntes Gerät löscht beim nächsten Start seine Daten und erscheint nur noch als Zahl; das neue Gerät erscheint, sobald das Profil wieder vorn ist; Konto löschen erst nach dem Angebot zu sichern und mit dem ganzen Wort, danach nichts mehr im Browser, `401` für das alte Zugangstoken, und das andere Gerät meldet sich beim nächsten Start ab | CI gegen die echte API; lokal gegen die Nachbildung |
| Fitness-Lens mit Pausentimer | Alle 10 Schritte bestanden, mit Smartphone und Desktop: Übung aus der Schnellerfassung, Übungen anlegen und ändern, ohne Netz Sätze mit Steppern, Pause mit „+15 s“ und „Weiter“, Pause läuft bis „Pause vorbei“, Zusammenfassung; danach Sätze und 25 XP auf dem anderen Gerät, „Training abschließen“ mit leerer nächster Einheit und „Letztes Mal“, Bestleistung | CI gegen die echte API; lokal gegen die Nachbildung |
| Aussagekraft des Tests mit zwei Geräten | Erkennt einen Server, der nach Ankunft statt nach Feldstempel entscheidet, und einen Stream ohne Kontofilter | Lokal, einmalig |
| Aussagekraft der Tests aus Teil 2 | Erkennen drei eingebaute Fehler: Datenbank bleibt nach dem Abmelden, kein Rettungspaket bei 409, Sitzung beim Anmeldedienst bleibt | Lokal, einmalig |
| Aussagekraft des Tests der Quest-Liste | Erkennt vier eingebaute Fehler: kein Ereignis beim Abhaken, wiederkehrende Quest springt nicht weiter, Sprach-Quest nicht als allgemeine, Korrektur nicht gelernt | Lokal, einmalig |
| Aussagekraft des Board-Tests | Erkennt vier eingebaute Fehler: „Fertig“ ohne XP, Klick nach dem Ziehen öffnet die Details, X ohne Wirkung, Server ohne V2 | Lokal, einmalig |
| Aussagekraft des Fitness-Tests | Erkennt fünf eingebaute Fehler: Pause endet nie, Satz ohne Ereignis, falsche Einheit in der Liste, Bestleistung schon beim ersten Satz, nächste Einheit beginnt nicht leer | Lokal, einmalig |
| Aussagekraft des Dev-Tests | Erkennt fünf eingebaute Fehler: XP bei jedem Haken, Haken bleiben nach dem Termin, „Beenden“ zählt die geplanten Minuten, Bugs als Schritte gezählt, zweite Fokus-Session | Lokal, einmalig |
| Aussagekraft des Wissens-Tests | Erkennt alle sieben eingebauten Fehler: Erkenntnis ohne Ereignis, Verknüpfung nur auf einer Seite, Quelle mit Erkenntnis entfernbar, Zeitleiste unsortiert, Tabs auf dem Desktop, „liest du gerade“ an der falschen Quelle, Verknüpfungen beim Ändern neu angelegt. `v4_knowledge.sql` erkennt alle zehn eingebauten Fehler der Migration | Lokal, einmalig |
| Aussagekraft des Sprach-Tests | Erkennt fünf von sechs eingebauten Fehlern: tägliche Quest hakt sich nicht ab, Akzente zählen, nur die letzte Bewertung je Karte zählt, Abhaken von Hand, Bewertung ohne Ereignis. Nicht erkannt: Zeitpunkte ohne Normalisierung, weil Chrome sie auch so liest; das prüft Vitest | Lokal, einmalig |
| Aussagekraft der Übungsformen | Der Browser-Test erkennt alle acht eingebauten Fehler: falsche Wahl stellt nicht zurück, falsches Paar zählt, Stimme ohne Sprache, Doppelte importiert, Wiedererkennen ohne Schlüssel, keine Lücke, wiedererkannte Karte bleibt im Plan, Wiedererkennen ohne LNG. Vitest erkennt sieben weitere in Plan, Import, Formen, XP und Schreiben, JUnit eine falsche Vorlage des Schlüssels | Lokal, einmalig |
| Aussagekraft des Home-Tests | Der Browser-Test erkennt alle sechs eingebauten Fehler: Rasttag wird nicht geschrieben, Hauptquest nach Titel statt Priorität, überall eine Spalte, Tippen öffnet nichts, Episode ohne Ereignisse, Knopf erkennt den Rasttag nicht. Vitest erkennt 16 weitere in Rasttag, Episode, Titel, Rhythmus, Balance, Terminen und Spalten, JUnit eine Vorlage mit Schlüssel | Lokal, einmalig |
| Aussagekraft des Raster-Tests | Der Browser-Test erkennt alle acht eingebauten Fehler: Anpassen auf dem Smartphone, Abhaken ohne Wirkung, X ohne Wirkung, Auswahl rückt nicht nach, F öffnet nichts, Größe ohne Wirkung, Ausgeblendetes nur am Desktop, Zurücksetzen speichert ein Objekt. Vitest erkennt zehn weitere, die SQL-Prüfung eine Migration ohne Prüfung auf ein Objekt | Lokal, einmalig |
| Aussagekraft des Progress-Tests | Der Browser-Test erkennt alle sieben eingebauten Fehler: keine Sätze gelesen, Radar ohne Stichtag, Verlauf ohne heute, Satz zum Erfolg bleibt stehen, auch der Desktop einspaltig, Progress rechnet nur beim ersten Öffnen, Antippen eines Stats ohne Wirkung. Vitest erkennt zwölf weitere in Vergleich, Radar, Klasse und Erfolgen | Lokal, einmalig |
| Aussagekraft des Profil-Tests | Der Browser-Test erkennt alle acht eingebauten Fehler: Name nur auf dem Gerät, Wochenziel ohne Wirkung auf Home, Stufen bei „Aus“, Balance bei „Aus“ in XP, Radar bei „Aus“, Welt ohne Neuladen, kein Hinweis auf dem anderen Gerät, Welt bleibt nach dem Abmelden. Vitest erkennt 14 weitere in Einstellungen, Namen, aktiven Tagen, Wochenziel, Kontrast und Löschen beim Abmelden, die SQL-Prüfung eine V6 ohne Grenze für das Wochenziel | Lokal, einmalig |
| Aussagekraft des Tests von Konto und Daten | Der Browser-Test erkennt alle neun eingebauten Fehler: keine Zeile in `devices`, kein Hinweis vor dem Export, Export ohne Netz, CSV ohne Byte-Reihenfolge-Marke, Entfernen ohne Wirkung, Liste lädt nicht neu, Löschen ohne Angebot zu sichern, Löschen mit halbem Wort, Löschen ohne Aufräumen. Vitest erkennt zwölf weitere in Aufrufen der API, Texten, Liste der Geräte, Dateinamen und Bestätigung | Lokal, einmalig |
| CI-Workflow | actionlint mit shellcheck ohne Befund; auf GitHub für Pull Request #15 alle sechs Jobs grün. Seit dem 24. Dezember 2026 ist das Repository öffentlich, dort kosten die normalen Runner nichts; Commits, die nur Doku ändern, tragen „[skip ci]“ | Lokal und CI |

## Nächste Schritte

Roadmap-Schritt 2 ist abgeschlossen und mit Pull Request #1 in `main`. Schritt 3, Teil 1 ist mit Pull Request #2 in `main`: Synchronisierung über PowerSync im Web, geprüft mit zwei Geräten ohne Netz (ADR 0018, freigegeben als E15). Teil 2 ist mit Pull Request #3 in `main`: Abmelden nach ADR 0012 mit Rettungspaket, iOS und Android mit SQLCipher und die Anmeldung per E-Mail-Code (ADR 0019, freigegeben als E16). Schritt 4, Teil 1 ist mit Pull Request #4 in `main`: Quest-Liste, Schnellerfassung mit Typerkennung, Details und Abhaken mit XP (ADR 0020, freigegeben als E17). Teil 2 ist mit Pull Request #5 in `main`: Board mit Migration V2, Desktop-Ansicht, Tastenkürzel und Befehlspalette (ADR 0021, freigegeben als E18). Damit ist Schritt 4 abgeschlossen. Schritt 5, Teil 1 ist mit Pull Request #6 in `main`: die Fitness-Lens mit Pausentimer ohne Netz (ADR 0022, freigegeben als E19). Teil 2 ist mit Pull Request #7 in `main`: die Dev-Lens und die Fokus-Session (ADR 0023, freigegeben als E20). Damit ist Schritt 5 abgeschlossen. Schritt 6, Teil 1 ist mit Pull Request #8 in `main`: die Sprach-Lens mit frei angelegten Sprachen und FSRS (ADR 0024, freigegeben als E21). Teil 2 ist mit Pull Request #9 in `main`: die Wissens-Lens mit Quellen, Zeitleiste und Verknüpfungen (ADR 0025, freigegeben als E22). Teil 3 ist mit Pull Request #10 in `main`: die Übungsformen und der Import aus CSV (ADR 0026, freigegeben als E23). Damit ist Schritt 6 abgeschlossen. Schritt 7, Teil 1 ist mit Pull Request #11 in `main`: Home mit Tagesepisode (ADR 0027, als E24 nach Hasans Anweisung vom 24. Dezember 2026 entschieden, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen). Teil 2 ist mit Pull Request #12 in `main`: Raster, Abhaken und Tastenkürzel auf Home (ADR 0028, ebenso als E25). Damit ist Schritt 7 abgeschlossen. Die vier Wochen eigener Nutzung, die die Roadmap danach vorsah, hat Hasan am 24. Dezember 2026 übersprungen. Schritt 8 bringt Version 1 in sechs Teilen: Progress, Profil, Konto und Daten, Explore, Herausforderungen und Anpassungsvorschläge sowie Widgets, Live Activities und Benachrichtigungen (ADR 0029, Punkt 1, neu geordnet in ADR 0030, Punkt 1, und ADR 0032, Punkt 1). Teil 1 ist mit Pull Request #13 in `main`: Progress (ADR 0029, als E26). Teil 2 ist mit Pull Request #14 in `main`: das Profil (ADR 0030, als E27). Teil 3 ist mit Pull Request #15 in `main`: Konto und Daten (ADR 0031, als E28). Teil 4 ist in Pull Request #16: Explore (ADR 0032, als E29). Details stehen in der [Bestandsaufnahme](docs/bestandsaufnahme.md), Abschnitte 19 bis 32.

Für den Betrieb fehlt noch, was Hasans Konten braucht: das Supabase-Projekt und PowerSync Cloud in der EU ([Anleitung](docs/betrieb/cloud-einrichtung.md)) sowie die Entwicklerkonten bei Apple und Google. Offen ist auch, wo PostgreSQL und die API laufen. Nach Explore folgen die Herausforderungen und Anpassungsvorschläge, dazu Combo-Zähler und Wochen-Arcs für „Voll“. Offen für Hasan: Laut Konzept zeigen erst bei „Voll“ Meldungen XP; die App zeigt sie wie in ADR 0023 und 0025 festgelegt auch bei „Dezent“ (ADR 0030, Punkt 8).
