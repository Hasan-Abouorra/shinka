# 0018 PowerSync-Anbindung, Teil 1: Sync Streams, Web-Client und Test mit zwei Geräten

- Status: festgelegt am 18. Dezember 2026 in Roadmap-Schritt 3, Teil 1, umgesetzt in Pull Request #2; freigegeben am 19. Dezember 2026 als E15, zusammen mit der Aufteilung von Schritt 3 in zwei Teile
- Grundlage: Roadmap-Schritt 3; ergänzt ADR 0002, 0003, 0011, 0012, 0015 und 0017, ändert keine davon

## Kontext

Schritt 3 bindet PowerSync an und prüft den Ablauf mit zwei Geräten offline. Er ist in zwei Teile geteilt, damit nicht alles auf einmal kommt. Teil 1 bringt die Synchronisierung im Web und einen automatischen Test mit zwei Geräten. Was Teil 2 bringt, steht unten.

## Entscheidung

1. **Sync Streams.** `sync/sync-config.yaml` nutzt Sync Streams (Edition 3) mit einem Stream `own_data`, den jedes Gerät automatisch abonniert. Er hat eine Abfrage je verteilter Tabelle: `profiles`, `devices`, `campaigns`, `missions`, `quests`, `quest_items`, `notes` und `events`. Jede Abfrage liefert nur Zeilen der eigenen Nutzer-ID (`auth.user_id()`) und nur, solange das Konto aktiv ist. Ein Konto mit Löschanfrage bekommt nichts mehr (ADR 0017). `users` selbst wird nicht verteilt.
2. **Quelldatenbank.** Die Publikation `powersync` und die Leserechte der Replikationsrolle stehen in `infra/powersync/source-setup.sql`, nicht in Flyway. Eine Publikation gilt für die ganze Datenbank, während die Tests der API je Test ein eigenes Schema anlegen. Das Skript läuft einmal nach der ersten Migration. Kommt eine verteilte Tabelle hinzu, braucht sie dort einen Eintrag; ein Test vergleicht die Listen.
3. **Paket `@shinka/sync`.** Es enthält alles, was nicht von der Plattform abhängt:
   - das Schema der lokalen Datenbank;
   - die Spalten und ihre Umwandlung;
   - das Schreiben mit Feldstempeln (ADR 0011) und die hybride Uhr;
   - den Abruf der Sync-Tokens und den Upload über die eigene API.

   Es darf nur den Kern und `@powersync/common` nutzen (Regel `sync-nur-mit-kern-und-powersync`). Die Plattform bringt die App mit, im Web `@powersync/web` mit wa-sqlite in einem Worker.
4. **Schreiben und Hochladen.** Die App schreibt nur über den lokalen Schreiber. Er setzt `user_id`, Zeitstempel und Feldstempel und lehnt Änderungen an geschützten Feldern ab. Hochgeladen wird in Stapeln von höchstens 500 Operationen über `POST /v1/sync/upload`. Was der Server ablehnt, vermerkt er in `upload_errors`; die App zeigt die Zahl an, und die Queue läuft weiter. Bei einem abgemeldeten Gerät (409), einem gesperrten Konto (403) oder einem unbekannten Konto (401) bleibt die Queue stehen, und die App meldet das Problem.
5. **Eine lokale Datenbank je Konto.** Der Dateiname enthält die Nutzer-ID (`shinka-<id>.sqlite`). So landen die Daten zweier Konten nie in derselben Datei (ADR 0012, Punkt 5).
6. **CORS.** Die API erlaubt Browsern nur die Herkünfte aus `SHINKA_WEB_ORIGINS`, nur unter `/v1/**` und ohne Cookies. Ist die Variable leer, gibt es kein CORS. Das JWKS braucht kein CORS, weil PowerSync es vom Server aus abruft.
7. **Sichere Herkunft.** Die Web-App läuft nur unter HTTPS oder `localhost`, weil die Web-Crypto-Funktionen für IDs (`crypto.randomUUID`, `getRandomValues`) es verlangen.
8. **Test-Anmeldedienst.** `infra/test-login/server.mjs` gibt es nur für Entwicklung und CI. Er stellt ES256-Tokens im Format von Supabase aus und spielt dessen Admin-API nach, damit API und App ohne Supabase-Projekt laufen. Im Betrieb zeigt `SHINKA_AUTH_ISSUER` auf Supabase; Tokens dieses Dienstes passen dort weder zum Aussteller noch zu den Schlüsseln.
9. **PowerSync in Entwicklung und CI.** Hier läuft die selbst betriebene Open Edition, Version 1.31.1 (Docker `journeyapps/powersync-service:1.31.1`), mit dem Bucket-Speicher in PostgreSQL. Die Tests prüfen die Sync-Konfiguration mit dem Compiler `@powersync/service-sync-rules` 0.45.3, den diese Version mitbringt. Beide werden gemeinsam angehoben. Auf Docker Hub gibt es die neueren Versionen 1.32.0 und 1.32.1 bisher nur mit dem Zusatz `-next`. Im Betrieb bleibt es bei PowerSync Cloud in der EU (E3, ADR 0003).
10. **Ende-zu-Ende-Test.** `e2e/two-devices.mjs` öffnet zwei Browser-Kontexte als zwei Geräte. Jedes hat ein eigenes Netz, das der Test abschalten kann. Acht Schritte prüfen:
    - Anmelden und Abgleich;
    - Anlegen und Ändern ohne Netz;
    - Zusammenführen getrennter Felder derselben Zeile;
    - Konflikte im selben Feld in beiden Richtungen: Es gewinnt der spätere Feldstempel, nicht der letzte Upload;
    - Abmelden mit Wechsel des Kontos.

    Der CI-Job `e2e` führt ihn gegen die echte API, PostgreSQL 17 und PowerSync aus. Video, Bericht und Protokolle legt er als Artefakt `e2e-zwei-geraete` ab.

## Teil 2 von Schritt 3

Noch nicht umgesetzt, jeweils mit Rücksprache vor fachlichen Entscheidungen:

- **iOS und Android** mit `@powersync/react-native` und SQLCipher (ADR 0012, Punkt 1).
  - Befund vom 18. Dezember 2026: `@powersync/react-native` 2.4.4 erwartet `@op-engineering/op-sqlite` als Peer-Abhängigkeit, `@powersync/op-sqlite` 0.9.17 gibt es weiterhin.
  - Welcher Weg die Verschlüsselung trägt, klärt Teil 2 vor jeder Änderung an ADR 0012.
- **Abmelden und Kontowechsel vollständig nach ADR 0012.**
  - Dazu gehören: Adapter für alle Einträge in `LOCAL_DATA`; Löschen der Geräte-ID; Abmelden des Geräts beim Server; vorher Hochladen oder Export anbieten; ein Rettungspaket bei 409.
  - In Teil 1 löscht das Abmelden der Testansicht die lokale Datenbank samt Upload-Queue und die Sitzung. Die Geräte-ID bleibt.
- **Anmeldung mit Supabase** statt des Test-Anmeldedienstes.
- **PowerSync Cloud in der EU** mit den Konten des Projekts.
- **Screens der App** statt der Testansicht `/sync`.

## Folgen

- Die Konfliktregeln aus ADR 0011 sind jetzt mit zwei echten Clients geprüft: Änderungen an verschiedenen Feldern derselben Zeile bleiben beide erhalten. Bei demselben Feld gilt der spätere Stempel.
- Jede neue verteilte Tabelle braucht drei Einträge: in der Migration, in `sync-config.yaml` und in `source-setup.sql`. Die Tests schlagen an, wenn einer fehlt.
- Ein Upgrade von PowerSync betrifft das Docker-Tag im CI-Workflow und die Version des Compilers in `packages/sync`.

## Im Code und geprüft durch

- `sync/sync-config.yaml`, `infra/powersync/service.yaml` und `source-setup.sql`, geprüft durch `packages/sync/test/sync-config.test.ts`.
- `packages/sync` mit 27 Vitest-Tests: Schreiber, Upload, Token, Uhr, API-Fehler, Tabellen und Sync-Konfiguration.
- `apps/app/src/sync/` und die Testansicht `apps/app/app/sync.tsx`.
- `apps/api/shinka-app`: `WebProperties` und `SecurityConfig`, geprüft durch `CorsTest`.
- `infra/test-login/server.mjs`.
- `e2e/` und der CI-Job `e2e`.
