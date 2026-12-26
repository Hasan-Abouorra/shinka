# Technische Bestandsaufnahme

- Stand: 8. Dezember 2026, ergänzt am 11., 13., 15., 18., 19., 20., 22., 24., 25. und 26. Dezember 2026 (Abschnitte 13 bis 45). Abschnitte 1 bis 17 entstanden auf dem Branch `schritt-1-bestandsaufnahme`, Abschnitt 18 auf `schritt-3-powersync`, Abschnitt 19 auf `schritt-3-teil-2`, Abschnitt 20 auf `schritt-4-teil-1`, Abschnitt 21 auf `schritt-4-teil-2`, Abschnitt 22 auf `schritt-5-teil-1`, Abschnitt 23 auf `schritt-5-teil-2`, Abschnitt 24 auf `schritt-6-teil-1`, Abschnitt 25 auf `schritt-6-teil-2`, Abschnitt 26 auf `schritt-6-teil-3`, Abschnitt 27 auf `schritt-7-teil-1`, Abschnitt 28 auf `schritt-7-teil-2`, Abschnitt 29 auf `schritt-8-teil-1`, Abschnitt 30 auf `schritt-8-teil-2`, Abschnitt 31 auf `schritt-8-teil-3`, Abschnitt 32 auf `schritt-8-teil-4`, Abschnitt 33 auf `schritt-8-teil-5`, Abschnitt 34 auf `schritt-8-teil-6`, Abschnitt 35 auf `schritt-8-teil-7a`, Abschnitt 36 auf `schritt-8-teil-7b`, Abschnitt 37 auf `schritt-9-xp-meldungen`, Abschnitt 38 auf `schritt-9-kampagnen`, Abschnitt 39 auf `schritt-9-ziele`, Abschnitt 40 auf `schritt-9-arcs`, Abschnitt 41 auf `schritt-9-belohnungen`, Abschnitt 42 auf `schritt-10-kaltstart`, Abschnitt 43 auf `schritt-11-barrierefreiheit`, Abschnitt 44 auf `schritt-11-android-schrift` und Abschnitt 45 auf `schritt-12-ios-simulator`
- Grundlage: der Code in diesem Repository und die tatsächlich ausgeführten Prüfungen, nicht die Beschreibungen im Konzept

## 1. Was es gibt

### Umgesetzt und getestet

| Bereich | Inhalt | Geprüft durch |
| --- | --- | --- |
| Domänenkern | UUIDv7, Ereignisse mit fachlichem Schlüssel, XP und Stufen, Wochenrhythmus, Konfliktregeln je Tabelle | Vitest |
| Lens-Katalog | Fünf Lenses (Dev, Fitness, Sprache, Wissen, Allgemein), je ein Ordner mit versionierten Zod-Schemas und Migrationskette | Vitest, Typprüfung |
| Typerkennung | Schnellerfassung: Lens, Titel, Termin, Uhrzeit, Wiederholung, Priorität, Dauer und Lens-Angaben wie Sätze oder Seiten; Vorschläge bei Unsicherheit; Lernen aus Korrekturen | Fester Testsatz mit 200 Sätzen und weitere Tests |
| Wiederholung nach FSRS | Paket `@shinka/srs` mit ts-fsrs 5.4.2: Kartenzustand aus den Bewertungen, fällige und neue Karten, Behaltenswahrscheinlichkeit | Vitest |
| Verträge | Export von 16 JSON Schemas, Konfliktregeln und Schlüsselvorlagen als Dateien für Java, OpenAPI 3.1 | Exportabgleich, Parität Zod/Ajv, Redocly |
| Upload-Verarbeitung | Reine Java-Fachlogik: Konfliktregeln, Idempotenz, Nutzlast-Prüfung, Besitzprüfung | 25 JUnit-Tests, lokal mit JDK 25 |
| Datenbank | Migration V1 für den Kern | 8 SQL-Prüfungen gegen PostgreSQL 16 |
| Architektur | 13 Abhängigkeitsregeln, Selbstprobe mit 16 Proben, Lint | dependency-cruiser, ESLint |

### Grundgerüst, aber noch nicht ausgeführt oder ohne Funktion

| Bereich | Stand |
| --- | --- |
| Spring-Modul | Sicherheitskonfiguration, Schema-Prüfung, ArchUnit- und Paritätstest sind geschrieben, aber nie gebaut worden: Maven Central war in der Arbeitsumgebung gesperrt, und die CI ist noch nicht gelaufen. Schema-Prüfung und Paritätstest wurden gegen nachgebaute Schnittstellen der Bibliotheken übersetzt. Nachtrag: Seit dem 15. Dezember 2026 baut die CI es mit Maven, und alle Tests sind grün (Abschnitt 17). |
| Expo-App | Ein Platzhalter-Screen; Typprüfung, Web-Build und Darstellung im Browser geprüft. iOS- und Android-Builds wurden nie erstellt. |
| Designsystem | Nur Tokens (Farben der drei Welten, Typografie, Bewegung); noch keine Komponenten. |
| CI | Workflow mit drei Jobs, mit actionlint und shellcheck geprüft, aber noch nie gelaufen. Nachtrag: Seit dem 15. Dezember 2026 läuft er auf GitHub, alle drei Jobs grün (Abschnitt 17). |
| Lokale Datenbank | Docker Compose geschrieben, hier nicht gestartet. |

### Nur dokumentiert

Konzept, ADRs oder OpenAPI beschreiben diese Teile, Code gibt es dafür noch nicht: API-Endpunkte für Upload, Sync-Token, Export und Löschung; Anmeldung und Zuordnung der Identitäten; PowerSync mit Sync Streams; lokale SQLite-Datenbank und ihre Verschlüsselung; Tabellen des Sprachmoduls und das Anpassungs-Log; Personalisierung, Screens, Widgets, Push; Row Level Security, Monitoring und die Datenschutz-Unterlagen.

## 2. Kritische Prüfung

### 2.1 Verschlüsselung der lokalen SQLite-Datenbank

Im Code gibt es noch keine lokale Datenbank; das Konzept verlangt Verschlüsselung mit einem Schlüssel im sicheren Gerätespeicher. Eine gewöhnliche SQLite-Datei ist unverschlüsselt.

PowerSync bietet dafür zwei Wege. Für React Native gibt es SQLCipher über `@powersync/op-sqlite`, eingeschaltet in der `package.json` und mit einem Schlüssel beim Öffnen. Das Web-SDK verschlüsselt mit SQLite3MultipleCiphers.

| Risiko | Folge | Vorschlag |
| --- | --- | --- |
| Native Module | Expo Go reicht nicht mehr; nötig ist ein Development Build | EAS Development Build für Android anlegen, sobald PowerSync kommt |
| Schlüsselverlust | Etwa nach einer Neuinstallation lässt sich die lokale Datei nicht mehr öffnen; nicht hochgeladene Änderungen gehen verloren | Schlüssel mit 32 Zufallsbytes beim ersten Start in `expo-secure-store`; bei Verlust lokale Datei verwerfen und neu synchronisieren |
| Web | Der Browser hat keinen sicheren Schlüsselspeicher; ein dort abgelegter Schlüssel schützt kaum | Entscheidung offen, siehe Abschnitt 8 |

Prüfung in Schritt 3: Die Datenbankdatei lässt sich ohne Schlüssel nicht lesen.

### 2.2 Löschungen über PowerSync

PowerSync erkennt Zeilen an ihrer Replica Identity, standardmäßig am Primärschlüssel, und überträgt damit auch Löschungen. Nur Tabellen ohne Replica Identity können ausschließlich einfügen. Alle Tabellen in V1 haben einen Primärschlüssel; der Standard genügt.

| Risiko | Stand |
| --- | --- |
| Eine gelöschte Zeile entsteht neu: PowerSync macht aus jedem INSERT ein PUT, und der Server übernimmt ein PUT als Upsert. Schreibt ein Gerät per „INSERT OR REPLACE“ auf eine Zeile, die ein anderes Gerät gelöscht hat, ist sie wieder da. | Offen. Die App schreibt Änderungen nur als UPDATE; ob der Server zusätzlich Löschvermerke prüft, wird in Schritt 2 entschieden. |
| Eine Feldänderung nach einer Löschung | Gelöst: Die Löschung gewinnt (Test in der Domäne). |
| Kaskaden bei der Kontolöschung | In der Datenbank geprüft. Dass jede kaskadierte Löschung auch auf den Geräten ankommt, prüft der Zwei-Geräte-Test in Schritt 3. |

### 2.3 Transaktionen und Idempotenz beim Upload

Wiederholte Uploads sind sicher: Ereignisse zählen über ID und fachlichen Schlüssel genau einmal (Domäne und eindeutiger Index), PUT, PATCH und DELETE lassen sich wiederholen. Transaktionen gibt es dagegen noch nicht, weil der Spring-Adapter fehlt. PowerSync bündelt Änderungen je lokaler Transaktion, der Upload-Vertrag kennt bisher nur eine flache Liste.

Risiken:

- Verletzt eine Operation eine Datenbankregel, bricht PostgreSQL die ganze Transaktion ab. Ohne Savepoint scheitert der ganze Upload, wird wiederholt und blockiert die Queue.
- Zusammengehörige Änderungen, etwa „Quest erledigt“ und das Ereignis dazu, könnten nur teilweise übernommen werden.

Vorschlag für Schritt 2: Der Upload-Vertrag bekommt eine Transaktionsklammer. Jede Transaktion des Geräts wird in einer eigenen Datenbanktransaktion übernommen, ganz oder gar nicht; eine abgelehnte Operation lehnt ihre Transaktion ab und wird protokolliert, die übrigen laufen weiter. Unerwartete Fehler ergeben 5xx; die Wiederholung bleibt idempotent. Testcontainers-Tests decken Abbruch mitten im Paket, Wiederholung und Regelverletzung ab.

Jetzt behoben: Eine neue Quest ohne Nutzlast und ein Wechsel der Lens ohne passende Nutzlast hätten erst in der Datenbank einen Fehler ausgelöst; die Domäne lehnt beides jetzt vorher ab.

### 2.4 Parallele Änderungen auf mehreren Geräten

| Datenart | Regel | Bewertung |
| --- | --- | --- |
| Einfache Felder | Je Feld gewinnt der zuletzt hochgeladene Wert; PATCH enthält nur geänderte Felder | Änderungen an verschiedenen Feldern verschmelzen. Aber: Ein Gerät, das lange offline war, überschreibt beim Hochladen neuere Werte anderer Geräte im selben Feld. |
| Listen | Eigene Zeilen je Schritt, Satz, Quelle | Ergänzungen gehen nicht verloren. |
| Ereignisse | Nur anhängen, fachlicher Schlüssel | Doppelte Erledigungen zählen einmal; der Server behält das zuerst hochgeladene Ereignis, alle Geräte übernehmen danach diesen Stand. |
| Löschung gegen Änderung | Löschung gewinnt | Siehe 2.2 zum PUT. |

Die Regel für Felder ist eine offene Entscheidung (Abschnitt 8).

### 2.5 Sicherheit der Benutzer- und Datenzugriffe

Jetzt behoben:

- Tokens: Geprüft wurden nur Signatur und Ablauf. Jetzt verlangt die Konfiguration auch Aussteller und Zielgruppe; mit `jwk-set-uri` fragt die API den Anmeldedienst dabei nicht beim Start ab. Ungeprüft, bis die CI läuft.
- Fremde Verweise: Eine Zeile konnte über eine bekannte ID auf die Zeile eines anderen Kontos zeigen, weil Fremdschlüssel nur die ID prüften. Jetzt laufen alle Verweise über `(id, user_id)`; eine SQL-Prüfung zeigt, dass es verboten ist, und schlägt gegen die alte Migration an.
- Die Besitzprüfung vergleicht `user_id` als UUID statt als Text.

Offen: Der Datenbank-Adapter muss jede Abfrage auf `user_id` beschränken (Vertrag im Port `RowStore`, Test in Schritt 2). Row Level Security als zweite Sperre, Begrenzung der Anfragen und ein Prüfprotokoll fehlen. Sync Streams müssen nach der Nutzer-ID aus dem eigenen Sync-Token filtern (Schritt 3). `upload_errors` speichert abgelehnte Daten und braucht eine Löschfrist (R3).

Stand 11. Dezember (Abschnitt 14): Jede Anweisung der Adapter filtert nach `user_id`; Tests gegen PostgreSQL und über HTTP versuchen fremde IDs und scheitern wie erwartet. Die Prüfung der Tokens hatte eine Lücke: Spring Boot nimmt ohne weitere Einstellung nur RS256 an, Supabase signiert neue Projekte mit ES256. Ein eigener Decoder erlaubt ES256 und RS256 und prüft `iss`, `aud` und `sub`. Weiter offen: Row Level Security, Begrenzung der Anfragen, Prüfprotokoll, Löschfrist für `upload_errors`.

### 2.6 Lange Offline-Nutzung

- Die Queue wächst beliebig; die App lädt in Paketen bis 500 Operationen hoch.
- Ist die Sitzung beim Anmeldedienst abgelaufen, muss der Nutzer sich neu anmelden; die lokalen Daten bleiben.
- Der Server nimmt jede exportierte Schema-Version an. Regel: Alte Versionen werden nicht entfernt, solange Geräte sie noch senden können; die App hebt Nutzlasten vor dem Upload auf die aktuelle Version.
- Die Reihenfolge der Ereignisse folgt der Geräteuhr. Eine falsch gestellte Uhr verschiebt höchstens die XP-Tagesregel.
- Ereignisse und Bewertungen wachsen ohne Ende, und XP wie FSRS rechnen aus allen. Später braucht es Zwischenstände.
- Der FSRS-Zustand hängt nur von der Menge der Bewertungen ab, nicht von der Reihenfolge ihres Eintreffens. Zufällige Streuung der Abstände bleibt aus, damit Telefon und Web dieselben Termine zeigen.

## 3. TypeScript, Zod, JSON Schema und Java

Abgedeckt: Exportabgleich der Schemas, Parität Zod und Ajv auf gemeinsamen Beispiel-Nutzlasten, Parität des Java-Validators (Test geschrieben, läuft mit der CI), Konfliktregeln, Upload-Protokoll und Schlüsselvorlagen über erzeugte Dateien (`ContractAlignmentTest`), Ereignistypen gegen Schemas zur Übersetzungszeit. Einmalig lokal geprüft: Alle exportierten Muster urteilen in JavaScript und `java.util.regex` über 1.078 Kombinationen gleich.

Jetzt behoben: Fachliche Schlüssel nehmen nur Text auf. Zahlen hätte Java als „5.0“ und JavaScript als „5“ geschrieben.

Offen: Ein Abgleich von OpenAPI und Java-Klassen fehlt, weil es diese Klassen erst mit Schritt 2 gibt. `SyncTables` kennt schon die Tabellen des Sprachmoduls und das Anpassungs-Log, V1 legt sie aber nicht an; bis Schritt 6 muss der Adapter Uploads dorthin ablehnen.

## 4. Datenbankmodell und Flyway

- V1 deckt den Kern ab; Sprach- und Anpassungstabellen fehlen bewusst.
- Jetzt behoben: Verweise über `(id, user_id)`, optionale Verweise mit `ON DELETE SET NULL (spalte)` (ab PostgreSQL 15).
- Offen: `updated_at` setzt kein Trigger, das übernimmt der Adapter, ebenso `payload_version` aus `payload.v`.
- Offen: `quests.due_on` ist ein Tag ohne Uhrzeit, die Typerkennung liefert aber Uhrzeiten wie „18 Uhr“.
- V1 wurde noch nirgends angewandt. Bis zum ersten Deployment darf V1 sich ändern, danach nur über neue Migrationen.

## 5. Spring-Boot-Integration

Das Modul wurde nie gebaut. Wahrscheinliche Fehlerquellen sind Namen von Startern und Bibliotheken in Spring Boot 4.2 und die API des JSON-Schema-Validators. Es fehlen: Controller, Adapter für die Ports `RowStore`, `EventStore` und `UploadErrorLog`, Transaktionen, Zuordnung der Identitäten, Ausgabe der Sync-Tokens und Tests mit Testcontainers.

Stand 11. Dezember (Abschnitt 14): Controller, Transaktionen, Zuordnung der Identitäten, Sync-Tokens und Wartungsaufgaben sind geschrieben, die Adapter verdrahtet. Statt Testcontainers laufen die HTTP-Tests gegen die PostgreSQL der CI. Gebaut wurde das Modul weiterhin nie; lokal ist es nur gegen nachgebildete Schnittstellen übersetzt.

## 6. Qualität und Aussagekraft der Tests

Stark: der feste Testsatz der Typerkennung, Paritätstests auf gemeinsamen Dateien, SQL-Prüfungen gegen echtes PostgreSQL, die Selbstprobe der Architekturregeln und Gegenproben. Absichtlich eingebaute Fehler wurden jeweils erkannt, etwa eine gelockerte Entscheidungsregel der Typerkennung (5 Tests schlagen an) oder die alte Migration ohne Besitzbindung.

Schwach: Die Upload-Verarbeitung läuft nur gegen Fakes im Speicher. Es gibt keine Integrationstests für Spring mit Datenbank, keine UI-Tests, keine Zwei-Geräte-Tests und kein Maß für die Abdeckung.

Stand 11. Dezember: Die Upload-Verarbeitung läuft zusätzlich gegen PostgreSQL (Abschnitt 12), und es gibt HTTP-Tests der Spring-Anwendung mit Datenbank (Abschnitt 14), die erst in der CI laufen. Weiter fehlen UI-Tests, Zwei-Geräte-Tests in der App und ein Maß für die Abdeckung.

## 7. Expo-Projekt und Plattformen

SDK 58, React Native 0.88 und Expo Router sind eingerichtet; Web-Build und Darstellung sind geprüft. Es fehlen Bundle-ID und Paketname, Icons, Splash, `eas.json` und ein Development Build. Der Platzhalter sollte sich mit Expo Go auf einem Android-Telefon öffnen lassen (`pnpm --filter @shinka/app start`), das ist aber ungeprüft. Sobald PowerSync, OP-SQLite und SecureStore dazukommen, reicht Expo Go nicht mehr.

## 8. Offene Entscheidungen

Alle fünf am 8. Dezember 2026 entschieden; Umsetzung und Prüfung in Abschnitt 11.

1. **Felder nach langer Offline-Zeit:** Stempel je Feld mit hybrider Uhr und Geräte-ID als Tie-Breaker (E9, ADR 0011).
2. **Verschlüsselung im Web:** Verschlüsselung im MVP nur auf iOS und Android; im Web zunächst nicht, aber architektonisch vorbereitet. Vollständiges Löschen beim Abmelden und Kontowechsel, keine Inhalte in Logs und Caches (E10, ADR 0012).
3. **Ritual und GRW:** eigene, schlanke Ritual-Lens (E11, ADR 0013).
4. **Uhrzeit für Termine:** Tag für ganztägige Aufgaben, Zeitpunkt mit Zeitzone für Termine (E12, ADR 0014).
5. **Löschvermerke auf dem Server** mit ausdrücklicher Wiederherstellung (E13, ADR 0015).

## 9. Offene Aufgaben, nach Priorität

Erledigt: Typerkennung und FSRS mit Tests; die Entscheidungen E9 bis E13 mit Auflagen (Abschnitte 11 und 13); Roadmap-Schritt 2 (Abschnitte 12 und 14).

1. CI zum ersten Mal ausführen und den Spring-Teil grün bekommen: Maven-Build, HTTP-Tests, Vertragstest, Java-Parität und ArchUnit. Blockiert, bis das Repository auf GitHub liegt.
2. Test der Cache-Header über HTTP; Löschfrist für `upload_errors`; Begrenzung der Anfragen.
3. Schritt 3: Upload-Adapter der App nach `sync/README.md`, Uhrkorrektur mit der Serverzeit, Löschadapter für jeden Eintrag in `LOCAL_DATA` samt Rettungspaket, Umgang mit `401`, `403`, `409` und `503`, Sync Streams mit Filter auf die Nutzer-ID und nur für aktive Konten; Löschablauf in den Einstellungen mit verpflichtendem Exportangebot (ADR 0017).
4. Mit dem Sprachmodul: Vokabeln als CSV. Vor dem Store-Start: Frist der Backups und Aufbewahrung der Protokolle (ADR 0004).
5. Offen zur Kontolöschung (ADR 0017): erneute Anmeldung vor der Löschung; Push für die Warnung an ein inaktives Gerät folgt später.

## Quellen

- PowerSync, Data Encryption: https://docs.powersync.com/client-sdks/advanced/data-encryption
- PowerSync, `@powersync/op-sqlite`: https://www.npmjs.com/package/@powersync/op-sqlite
- PowerSync, Implementing Schema Changes (Replica Identity): https://docs.powersync.com/maintenance-ops/implementing-schema-changes
- PowerSync Service, Issue 397 (Replica Identity): https://github.com/powersync-ja/powersync-service/issues/397
- Spring Security, OAuth 2.0 Resource Server JWT: https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html

## 10. Auswirkungen der Entscheidungen E9 bis E13

Geprüft am 8. Dezember 2026 vor den Änderungen. Ausgangsstand: alle lokalen Prüfungen grün (413 TypeScript-Tests, 25 Java-Tests, 8 SQL-Prüfungen, Verträge, Architekturregeln).

| Entscheidung | Betroffen | Auswirkung | Umgang |
| --- | --- | --- | --- |
| E9 Feldweise Konfliktlösung | Kern (Konfliktregeln), Verträge, Java-Domäne (`UploadProcessor`, Port `RowStore`), alle Tabellen mit `fields-lww`, OpenAPI | Die Regel `fields-lww` bekommt eine neue Bedeutung: Je Feld gewinnt die letzte Änderung nach hybrider Uhr und Geräte-ID, nicht mehr der letzte Upload. PUT und PATCH bringen je Feld einen Zeitstempel mit. Der Server muss den gespeicherten Stand lesen, statt blind zu überschreiben. | Port `RowStore` neu geschnitten, Spalte `field_versions` je Tabelle, neue Antwort `IGNORED_STALE`. Bestehende Tests behalten ihre Aussage und bekommen Zeitstempel; neue Tests prüfen, dass jede Reihenfolge der Uploads dasselbe Ergebnis liefert. |
| E9 zusammen mit E12 | Terminfelder | Feldweise Auflösung könnte Tag, Zeitpunkt und Zeitzone von verschiedenen Geräten mischen und einen ungültigen Termin erzeugen. | Feldgruppen: `due` (Tag, Zeitpunkt, Zone) und `payload` (Lens oder Art und Nutzlast) teilen sich einen Zeitstempel und ändern sich nur gemeinsam. Die bisherige Regel „Lens nur mit Nutzlast“ geht darin auf. |
| E13 Löschvermerke | Datenbank (neue Tabelle, Trigger), Java-Domäne, OpenAPI, Konfliktregeln | Ein PUT auf eine gelöschte ID wird ignoriert statt angelegt. Auch Löschungen per Kaskade brauchen Vermerke. Zum Aufräumen muss der Server wissen, welches Gerät wann zuletzt synchronisiert hat. | Trigger schreibt Vermerke und sperrt das Wiedereinfügen; die Domäne prüft zusätzlich. Wiederherstellen ist eine eigene Operation. Geräte melden ihren Sync-Stand beim Abruf des Sync-Tokens. |
| E12 Termine mit Zeitzone | Tabelle `quests`, Kern, Typerkennung | Neue Spalten für Zeitpunkt und Zeitzone samt Prüfungen. Die Typerkennung liefert Tag und Uhrzeit, daraus wird eine ganztägige Aufgabe oder ein Termin. | Umrechnung mit Sommerzeit im Kern, getestet für Europe/Berlin. |
| E11 Ritual-Lens | Lens-Katalog, Typerkennung, Beispielsätze, Verträge, App-Ansicht | Neuer Lens-Ordner; Kern, Server-Code und Datenbankschema bleiben unverändert. Signale wie Journaling oder Meditation wandern von Allgemein zur Ritual-Lens; die Beispielsätze dazu erwarten künftig Ritual. Das ist eine fachliche Änderung, keine Abschwächung. | Drei neue Schemas mit Beispiel-Nutzlasten, neue Beispielsätze. |
| E10 Lokale Daten | ADR 0004, App ab Schritt 3, Java-Klassen mit Nutzlast | Kein Datenmodell betroffen. `UploadOperation.toString()` gibt bisher die ganze Nutzlast aus; landet eine Operation in einem Log, stehen dort Inhalte. | `toString()` ohne Inhalte, Hilfsfunktion für sichere Logs im Kern, Löschregeln als Abnahmekriterien für Schritt 3. |
| Migrationen | V1 | V1 wurde nie ausgerollt; die Änderungen gehen deshalb in V1 statt in eine V2. Wer V1 lokal angewandt hat, legt die Datenbank neu an. | Hinweis im README. |
| PowerSync | Sync Streams ab Schritt 3 | `field_versions` wird mitsynchronisiert, damit Geräte ihre hybride Uhr nachziehen können. Löschvermerke bleiben auf dem Server. Zeitpunkte kommen als ISO-Text an. Löschungen laufen weiter über die Replica Identity. | In `sync/README.md` festgehalten. |

## 11. Ergebnis der Umsetzung von E9 bis E13

Geprüft am 8. Dezember 2026 nach den Änderungen. Alle lokalen Prüfungen grün.

| Bereich | Vorher | Nachher |
| --- | --- | --- |
| TypeScript-Tests | 413 | 488 |
| Sätze im festen Testsatz der Typerkennung | 200 | 216 |
| Schemas und Regeldateien in `contracts` | 16 und 3 | 19 und 5 |
| Java-Tests der Domäne | 25 | 59 |
| SQL-Prüfungen | 8 | 8 und 11 in `v1_sync.sql` |
| Web-Build der App mit Darstellung | 5 Lenses | 6 Lenses, ohne Konsolenfehler |

Ob die neuen Tests etwas aussagen, wurde mit absichtlich eingebauten Fehlern geprüft. Alle wurden erkannt:

- Schema: Aufräumen ohne Rücksicht auf Geräte, Einfügen trotz Löschvermerk, fehlender Trigger für eine Tabelle, ungeprüfter Tag eines Termins.
- Java: gleicher Stempel gewinnt, keine Begrenzung von Stempeln aus der Zukunft, Löschvermerk übergangen, Feldgruppen ungeprüft, Geräte-ID nicht als Tie-Breaker.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `UploadProcessorTest`: Die Hilfsfunktionen für PUT und PATCH fügen Stempel hinzu, `process` bekommt eine Geräte-ID. Die erwarteten Ergebnisse sind unverändert.
- `capture-examples.ts`: Fünf Sätze („Journaling heute Abend“, „Meditieren jeden Morgen“, „Weekly Review“, „Tagebuch schreiben“, „Morgenroutine aufschreiben“) erwarten Ritual statt Allgemein, bei gleicher Strenge und zusätzlich mit der Art des Rituals.
- `openapi.test.ts` erwartet die neue Antwort `IGNORED_STALE`, weil Kern und OpenAPI dieselbe Liste führen.

### Änderungen am Datenmodell

- `field_versions` in allen sieben Tabellen mit einfachen Feldern.
- `quests.due_at` und `quests.due_tz` mit Prüfungen; `profiles.timezone` muss eine IANA-Zone sein.
- `profiles.id` ist die ID des Kontos, damit zwei Geräte dasselbe Profil schreiben.
- `devices.last_sync_at` entfällt: Den Sync-Zustand führt der Server mit seiner Uhr in `device_sync_states`.
- Neue Tabelle `tombstones` mit Triggern und den Funktionen `touch_device`, `purge_tombstones`, `retire_inactive_devices`.

### Bewusste Grenzen

- Uhren, die mehr als 5 Minuten vorgehen, begrenzt der Server auf seine Zeit. Für sie hängt das Ergebnis vom Ankunftszeitpunkt ab (ADR 0011).
- Ein Gerät, das sich nach über 180 Tagen wieder meldet, verliert seine noch nicht übertragenen Änderungen (ADR 0015).

Beide Grenzen sind seit den Auflagen vom 8. Dezember aufgehoben (Abschnitt 13).

### Weiterhin nicht lokal prüfbar

Spring-Modul, Java-Parität der Nutzlasten (jetzt mit drei neuen Schemas), ArchUnit und der Maven-Build laufen erst in der CI.

## 12. Roadmap-Schritt 2, erster Teil: Datenbankzugriff

Geprüft am 8. Dezember 2026. Spring Boot lässt sich in dieser Umgebung nicht bauen, deshalb kommt zuerst der Teil, der sich vollständig lokal prüfen lässt: die Adapter für die Ports der Domäne, mit reinem JDBC gegen PostgreSQL (ADR 0016).

| Bereich | Ergebnis |
| --- | --- |
| Domäne | Jede Operation läuft in einer eigenen Klammer; lehnt der Speicher sie ab, wird nur sie `REJECTED`. Erst sperren, dann den Löschvermerk lesen. 61 Tests grün. |
| Datenbankzugriff | Neues Modul `shinka-persistence` mit Adaptern für Zeilen, Löschvermerke, Ereignisse, abgelehnte Operationen und Geräte sowie Sicherungspunkten. 12 Tests grün, 9 davon gegen PostgreSQL 16 mit den echten Migrationen. |
| Aussagekraft | Sicherungspunkt ohne Rücknahme, Lesen ohne Sperre, Meldung der Datenbank als Grund und ungeprüfte Spaltennamen werden alle erkannt. Ohne Datenbank werden die Integrationstests übersprungen, nicht rot. |
| Sicherheit | Spaltennamen nur aus dem Schema; ein Versuch, SQL über einen Spaltennamen einzuschleusen, wird abgelehnt und erreicht die Datenbank nicht. Gründe ohne Inhalte, `logServerErrorDetail` aus. |
| CI | Der Java-Job bekommt eine eigene PostgreSQL 17; `actionlint` ohne Befund. Maven-POMs sind gültiges XML, gebaut werden sie erst in der CI. |

Noch nicht verdrahtet: `shinka-app` hängt noch nicht von `shinka-persistence` ab. Das folgt mit den Endpunkten (erledigt, Abschnitt 14).

## 13. Auflagen zu E9 und E13

Freigegeben am 8. Dezember 2026 mit Auflagen, umgesetzt am selben Tag (ADR 0011, 0012, 0015).

| Auflage | Umsetzung | Geprüft durch |
| --- | --- | --- |
| E9: Der Server korrigiert nur den Zeitstempel, protokolliert es und liefert bei Wiederholungen dasselbe Ergebnis | `stamp_corrections`: Derselbe ursprüngliche Stempel bekommt immer dieselbe Korrektur, die Korrekturen eines Geräts steigen streng an, das Ergebnis nennt die Korrektur | `FieldMergeTest`, `FieldStampTest`, `PostgresUploadTest` |
| E9: Fünf-Minuten-Grenze, Geräte-ID als zweites Kriterium, Stempel im erlaubten Bereich bleiben unverändert | Unverändert aus E9 übernommen | `FieldStampTest`, Grenzfälle in `contracts/generated/stamp-examples.properties` |
| E13: Warnung nach 150 Tagen, Ablauf nach 180 Tagen, vollständiger Neuabgleich | `mark_expiring_devices`, Ausmusterung, neue Geräte-ID; seit Abschnitt 14 auch ohne Wartungsaufgabe durchgesetzt | `DeviceGenerationTest`, `db/tests/v1_sync.sql`, `SyncApiTest` |
| E13: Alte Uploads der vorherigen Gerätegeneration bringen nichts zurück | Anfragen mit der alten Geräte-ID scheitern (`409`); Änderungen mit Stempeln abgemeldeter Geräte werden auch unter neuer ID abgelehnt | `DeviceGenerationTest`, `PostgresUploadTest` |
| E13: Nicht übertragene Änderungen werden nicht stillschweigend gelöscht | Löschplan im Kern mit Rettungspaket: beim Abmelden Export anbieten, bei einem abgelaufenen Gerät aufbewahren und nach dem Neuabgleich zur Übernahme anbieten | `local-data.test.ts` |
| E13: Löschvermerke erst entfernen, wenn kein gültiges Gerät sie braucht | Unverändert aus E13 | `db/tests/v1_sync.sql` |

### Bestehender Test, der fachlich geändert wurde

`local-data.test.ts`: Der Test „löscht bei jedem Anlass alle lokalen Daten“ verlangte, dass auch ein abgelaufenes Gerät alles löscht. Die Auflage zu E13 verlangt das Gegenteil für nicht übertragene Änderungen. Der Test ist deshalb aufgeteilt: Beim Abmelden und Kontowechsel wird weiterhin alles gelöscht, bei einem abgelaufenen Gerät alles außer dem Rettungspaket, und ein neuer Test verlangt, dass Änderungen nie ohne Angebot verloren gehen. Das ist eine Änderung der Vorgabe, keine Abschwächung.

## 14. Roadmap-Schritt 2, zweiter Teil: Konten, Anmeldung, Geräte, Export, Kontolöschung, Spring

Geprüft am 11. Dezember 2026. Entscheidungen in ADR 0017.

| Bereich | Ergebnis | Wo geprüft |
| --- | --- | --- |
| Konten | Eigene Nutzer-ID nur aus dem geprüften Token; gleichzeitige erste Anmeldungen ergeben ein Konto; ein Konto entsteht nur, wenn der Anmeldedienst den Nutzer noch kennt | Domäne, PostgreSQL mit zwei Verbindungen; über HTTP mit acht parallelen Anfragen in der CI |
| Anmeldung | Eigener Decoder für ES256 und RS256 mit `iss`, `aud`, `sub`; Sync-Tokens mit ES256, `kid` und öffentlichem JWKS | Tests über HTTP mit fremdem Aussteller, fremder Zielgruppe, fremdem Schlüssel, abgelaufenem Token, HS256 und Sync-Token als Anmeldung (CI) |
| Geräte | Liste, Entfernen und Abmelden nur eigener Geräte; die 180-Tage-Regel gilt bei jedem Kontakt und Upload, auch ohne Wartungsaufgabe | `db/tests/v1_sync.sql`, PostgreSQL, HTTP (CI) |
| Export | Jede Tabelle mit `user_id`, jede Zeile genau einmal, keine fremden Daten, wiederholbar, als Datei | PostgreSQL; HTTP mit Abgleich gegen den Vertrag (CI) |
| Kontolöschung | Sofort gesperrt, alle Geräte abgemeldet; Wartungsaufgabe löscht erst beim Anmeldedienst, dann alles per Kaskade; ein altes Token bringt nichts zurück | Domäne, PostgreSQL über alle Tabellen, `db/tests/v1_accounts.sql`, HTTP (CI) |
| Spring | Controller, Transaktionen, Fehler als Problem Details, Wartungsaufgaben mit Advisory-Sperre | Gegen nachgebildete Schnittstellen übersetzt; ausgeführt nur in der CI |
| Vertrag | OpenAPI um alle Endpunkte ergänzt, Exportformat korrigiert; ein Test vergleicht die Endpunkte von Spring mit dem Vertrag | TypeScript lokal, Java in der CI |

### Lücken, die dabei gefunden und geschlossen wurden

- Die 180-Tage-Regel hing am Lauf der Wartungsaufgabe. Ein Gerät, das sich nach 200 Tagen vor dem nächsten Lauf meldete, wäre wieder in den Sync gekommen. Jetzt prüfen Token-Abruf und Upload selbst (`device_is_revoked`), und die Ausmusterung bleibt gespeichert, auch wenn die Anfrage mit `409` endet.
- Ein Token aus der Zeit vor einer Kontolöschung hätte bis zu seinem Ablauf ein neues, leeres Konto anlegen können. Jetzt fragt die API vor dem Anlegen beim Anmeldedienst nach.
- Die Konfiguration der Token-Prüfung hätte Tokens neuer Supabase-Projekte abgewiesen (nur RS256).
- Der Entwurf des Exportformats im OpenAPI-Vertrag passte nicht zum tatsächlichen Export.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt. `AccountsTest` und `PostgresAccountsTest` bekommen einen nachgebildeten Anmeldedienst statt einer Liste, weil der Port nun zwei Aufrufe hat; die Erwartungen sind unverändert. Die Tests des Datenbankzugriffs schlagen in der CI fehl, statt übersprungen zu werden, wenn die Datenbank fehlt.

### Aussagekraft

Absichtlich eingebaute Fehler, alle erkannt: Kontakt ohne Ablaufprüfung, Ablauf ohne Ausmusterung, Ablauf erst nach 190 Tagen, Konto ohne Rückfrage beim Anmeldedienst, Löschanfrage legt ein Konto an, Secret Key als Bearer, schon gelöschter Nutzer als Fehler, Anfrage für einen fremden Anmeldedienst, weiche statt endgültiger Löschung, fehlende Kaskade einer Tabelle.

### Nicht lokal prüfbar

Maven Central ist in dieser Umgebung gesperrt. Der Spring-Teil ist deshalb nur gegen nachgebildete Schnittstellen übersetzt, deren Signaturen mit der Dokumentation von Spring Boot 4.2, Spring Security 7.2 und Nimbus abgeglichen wurden. Ob Spring den Kontext startet, Flyway in das Testschema migriert und die 21 HTTP-Tests grün sind, zeigt erst der erste CI-Lauf. Vokabeln als CSV gibt es noch nicht, weil es die Vokabeltabellen noch nicht gibt; der JSON-Export erfasst sie automatisch, sobald sie kommen.

## 15. Freigabe von ADR 0017 mit Festlegungen

Freigegeben am 13. Dezember 2026 als E14. Umgesetzt am selben Tag; Schritt 2 gilt erst nach einem grünen CI-Lauf als abgeschlossen.

| Festlegung | Umsetzung | Geprüft durch |
| --- | --- | --- |
| Frist 0, kein Widerruf, Löschung unmittelbar | Die Löschanfrage löscht in derselben Anfrage endgültig; die Einstellung für eine Frist ist entfallen | `AccountsTest`, `AccountApiTest` (CI) |
| Sitzungen, Sync-Tokens, Geräte | Löschen beim Anmeldedienst beendet dessen Sitzungen; keine neuen Sync-Tokens, ausgestellte laufen nach höchstens 15 Minuten ab; Geräte sofort abgemeldet; alte Tokens ergeben `401` | `AccountApiTest` (CI) |
| Fehler erkennen und wiederholen | Gescheiterte Versuche am Konto vermerkt und protokolliert, Wiederholung durch die Wartungsaufgabe je Konto in eigener Transaktion, Fehler im Protokoll ab einer Stunde Verzug | `AccountsTest`, `PostgresAccountsTest`, `AccountApiTest` (CI) |
| Backups und Aufbewahrung | Löschquittung mit interner Nutzer-ID im Protokoll, um Löschungen nach dem Zurückspielen eines Backups zu wiederholen; Fristen vor dem Store-Start in ADR 0004 | Dokumentiert, kein Code außer der Quittung |
| Export vor der Löschbestätigung | Vertrag und ADR verlangen das Angebot (JSON, Vokabeln als CSV); umgesetzt wird es im Löschablauf der App | Noch kein Code: Einstellungen der App, Vokabeltabellen |
| Anmeldedienst nicht erreichbar | `503` mit verständlichem Text und `Retry-After: 30`, nichts angelegt, neuer Versuch klappt | `AccountApiTest` (CI) |
| Warnung nach 150 Tagen | Unverändert | `MaintenanceJobsTest` (CI) |

### Bestehender Test, der fachlich geändert wurde

`AccountsTest`: Der Test „wartet die Frist ab und löscht nie aktive Konten“ prüfte eine Frist, die es nach der Festlegung nicht mehr gibt. An seiner Stelle prüft „löscht ohne Frist sofort und nie aktive Konten“ die neue Vorgabe; der Teil zu aktiven Konten bleibt und prüft zusätzlich, dass der Anmeldedienst ein aktives Konto nie löscht. Das ist eine Änderung der Vorgabe, keine Abschwächung.

### Aussagekraft

Absichtlich eingebaute Fehler, alle erkannt: gescheiterter Versuch ohne Vermerk, aktives Konto beim Anmeldedienst gelöscht, Verzug ohne Altersgrenze gezählt, Wiederholung als Erfolg gezählt, Versuche in der Datenbank nicht hochgezählt.

## 16. Gleichzeitige Löschläufe und Integrationstest gescheiterter Löschungen

Prüfauftrag vom 13. Dezember 2026, umgesetzt am selben Tag. Entscheidung als Nachtrag in ADR 0017, Punkte 23 bis 27.

### Befund

`MaintenanceJobs` führte die drei Aufgaben in SQL unter einer Advisory-Sperre aus, die Wiederholung der Kontolöschungen nicht. Zwei Instanzen, oder die Löschanfrage und die Wartungsaufgabe, konnten deshalb dieselbe offene Löschung zugleich bearbeiten. Das Ergebnis war trotzdem richtig, weil jeder Schritt wiederholbar ist: Der Anmeldedienst meldet eine schon gelöschte Identität als erledigt, und das zweite Löschen in PostgreSQL findet keine Zeile mehr. Zwei echte Fehler gab es aber:

- Der Anmeldedienst wurde für dasselbe Konto doppelt aufgerufen.
- Eine wiederholte Löschanfrage, etwa ein neuer Versuch der App während einer laufenden Löschung, wartete auf deren Ende, fand dann keine Zeile mehr und endete mit `500` statt `404`.

Dazu kam eine Lücke in der Reihenfolge: Die Wartungsaufgabe nahm immer die ältesten 50 offenen Löschungen. Scheitern genau diese dauerhaft, kämen neuere nie an die Reihe.

### Umsetzung

| Punkt | Umsetzung |
| --- | --- |
| Reservierung | Jeder Versuch reserviert sein Konto zu Beginn seiner Transaktion: `SELECT … FOR UPDATE SKIP LOCKED` auf `users`, nur bei `deletion_requested`. Ein zweiter Lauf wartet nicht, sondern meldet `IN_PROGRESS` und ruft den Anmeldedienst nicht auf |
| Abbruch | Die Sperre endet mit der Transaktion, auch wenn der Prozess abbricht. Hängt ein Lauf, beendet PostgreSQL seine Sitzung nach zwei Minuten ohne Anweisung (`idle_in_transaction_session_timeout`, nur für diese Transaktion) |
| Kein verlorener Auftrag | Der Auftrag steht im Konto und verschwindet erst mit der erfolgreichen Löschung |
| Reihenfolge | Erst Löschungen ohne Fehlversuch, dann die am längsten nicht versuchten |
| Wiederholte Löschanfrage | Findet sie kein Konto mehr, antwortet die API `404` wie bei jeder späteren Wiederholung; `IN_PROGRESS` ergibt `deletion_requested` |
| Wartungslauf | Ein Konto, dessen Fehlversuch sich nicht einmal vermerken lässt, hält die übrigen nicht mehr auf; der Bericht zählt übersprungene Konten (`inProgress`) |

Eine Advisory-Sperre für den ganzen Lauf scheidet aus: Sie müsste über viele Transaktionen gehalten werden, bliebe nach einem Fehler an einer Verbindung im Pool hängen und deckte die Löschung in der Anfrage selbst nicht ab.

### Tests und wo sie gelaufen sind

| Test | Prüft | Lokal | GitHub-CI |
| --- | --- | --- | --- |
| `PostgresAccountDeletionTest`, 6 Tests | Festgeschriebene Transaktionen auf getrennten Verbindungen gegen PostgreSQL: Anmeldedienst scheitert, Konto bleibt gesperrt, Fehlversuch gezählt, Wiederholung löscht bei Supabase und dann alles in PostgreSQL, ein weiterer Lauf ruft nichts mehr auf; Supabase löscht, die Transaktion in PostgreSQL scheitert (Testtrigger), der nächste Versuch löst es auf; zwei Läufe zugleich und Abbruch des ersten; hängender Lauf; Grenze nur für die Löschtransaktion; Löschanfrage während der Löschung | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17.12 |
| `PostgresAccountsTest`, neuer Test | Reihenfolge der Wiederholungen | Grün | Grün |
| `AccountsTest`, 2 neue Tests | Überspringen bei fremder Reservierung, Löschanfrage ohne Konto | Grün | Grün |
| `AccountDeletionRetryTest`, 3 Tests | Der ganze Ablauf über HTTP und `MaintenanceJobs.runAll()` mit der echten Anwendung, samt Protokollzeilen: Ausfall des Anmeldedienstes, Fehler in PostgreSQL nach der Löschung bei Supabase, eine zweite Instanz hält das Konto und bricht ab | Nicht ausgeführt, nur gegen nachgebildete Schnittstellen übersetzt | Grün, erstmals am 15. Dezember 2026 |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt. `AccountsTest` und `PostgresAccountsTest` erwarten den Zeitpunkt der Löschanfrage nun als `Optional`, weil die Anfrage kein Konto mehr finden kann; die erwarteten Werte sind gleich. Die Hilfe `assertAllDataGone` ist aus `AccountApiTest` in die gemeinsame Testbasis gewandert, und der nachgebildete Anmeldedienst zählt seine Löschaufrufe.

### Aussagekraft

Absichtlich eingebaute Fehler, alle erkannt: Reservierung ohne `SKIP LOCKED`, Reservierung ohne Zeilensperre, keine Grenze für hängende Läufe, Löschanfrage ohne Konto wirft, alte Reihenfolge, Versuch ohne Reservierung, fremde Reservierung als erledigt gewertet. Nicht erkannt und ohne Wirkung: Geräte eines schon gelöschten Kontos abmelden, denn es gibt keine mehr.

## 17. Erster CI-Lauf auf GitHub

Am 15. Dezember 2026 ist das Repository `Hasan-Abouorra/shinka` angelegt worden. `main` (`5cb03a6`) und `schritt-1-bestandsaufnahme` (`0bcc678`) sind mit voller Historie gepusht, Pull Request #1 führt die 15 Commits nach `main`. Beide CI-Läufe waren beim ersten Versuch grün: der für `main` nach dem Push und der für den Pull Request. Eine Korrektur war nicht nötig.

### Umgebung

GitHub Actions auf Ubuntu 24.04, JDK 25.0.5, Maven mit allen vier Modulen, Spring Boot 4.2.0 und PostgreSQL 17.12 als Dienst.

### Ergebnis je Job

| Job | Ergebnis |
| --- | --- |
| TypeScript, Lint, Verträge und Architekturregeln | 19 Testdateien mit 494 Tests grün, 25 Vertragsdateien aktuell, OpenAPI gültig, keine Verstöße gegen Abhängigkeitsregeln, alle 16 Proben schlagen an, Web-Build der App erfolgreich |
| Migrationen und Zusagen der Datenbank | Migration in Versionsreihenfolge angewendet; `v1_accounts.sql`, `v1_invariants.sql` und `v1_sync.sql` bestanden |
| Backend | Maven-Build erfolgreich. Domäne 91 Tests, Datenbankzugriff 31, Spring-Anwendung 158; keine Fehler, keiner übersprungen, und der Schritt „Kein Test darf übersprungen worden sein“ bestätigt das anhand der Surefire-Berichte |

Die 158 Testfälle der Spring-Anwendung stammen aus 46 Testmethoden: Die Schema-Parität erzeugt aus 2 Testfabriken 114 einzelne Fälle.

### Lokal gegenüber CI

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| Echter Maven-Build mit den Spring-Abhängigkeiten | Nicht möglich, nur Übersetzung gegen nachgebildete Schnittstellen | Grün |
| Spring-Tests über HTTP gegen PostgreSQL (26) | Nicht ausgeführt | Grün |
| ArchUnit (5), Schema-Parität (117 Fälle), Vertragstest (2), Token-Signatur (4), Transaktionsprüfung (1) | Nicht ausgeführt | Grün |
| Supabase-Adapter (5) | Grün | Grün |
| Domäne (91) und Datenbankzugriff (31) | Grün, ohne Maven gegen PostgreSQL 16 | Grün, mit Maven gegen PostgreSQL 17.12 |
| TypeScript, Verträge, Architekturregeln, SQL-Prüfungen | Grün | Grün |
| Web-Build der App | Zuletzt am 8. Dezember | Grün |

Erst in der CI erfolgreich waren also der Maven-Build mit den echten Spring-Abhängigkeiten und alle Spring-Tests außer denen des Supabase-Adapters, darunter alle 26 über HTTP. Damit ist die Bedingung für den Abschluss von Roadmap-Schritt 2 erfüllt.

### Hinweis aus dem Build

Maven meldet zwei Warnungen: Die Metadaten zweier Repositories, die Flyway-Abhängigkeiten angeben (`flyway-community-db-support` bei GitHub Packages und ein Feed von Redgate), antworten mit `401`. Der Build bekommt trotzdem alles, was er braucht, und das Ergebnis ändert sich dadurch nicht. Geändert wurde deshalb nichts.

## 18. Roadmap-Schritt 3, Teil 1: PowerSync im Web und zwei Geräte ohne Netz

Freigegeben am 18. Dezember 2026, zusammen mit dem Auftrag, die Anwendung selbstständig zu testen und das Ergebnis als Video zu zeigen. Die Entscheidungen stehen in ADR 0018. Hasan hat sie am 19. Dezember 2026 als E15 freigegeben, zusammen mit der Aufteilung von Schritt 3 in zwei Teile. Kosten und Lizenz von PowerSync stehen in ADR 0003.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Sync Streams | `sync/sync-config.yaml`: ein Stream für die acht verteilten Tabellen, nur eigene Zeilen und nur bei aktivem Konto |
| Quelldatenbank | `infra/powersync/source-setup.sql` mit Publikation und Leserechten, `infra/powersync/service.yaml` |
| Paket `@shinka/sync` | Lokales Schema, Spalten und Umwandlung, Schreiben mit Feldstempeln, Upload, Sync-Tokens, hybride Uhr; eigene Architekturregel |
| App | Lokale Datenbank im Browser (wa-sqlite im Worker), eine Datei je Konto, Testansicht `/sync` |
| API | CORS für die Herkünfte aus `SHINKA_WEB_ORIGINS` |
| Test-Anmeldedienst | `infra/test-login/server.mjs`, nur für Entwicklung und CI |
| Test mit zwei Geräten | `e2e/two-devices.mjs` mit Video, CI-Job `e2e` |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 521 Tests, darunter 27 für `@shinka/sync`, 14 Architekturregeln, 18 Proben | Grün | Grün |
| Sync-Konfiguration mit dem Compiler von PowerSync | Grün | Grün |
| Sync Streams gegen laufendes PowerSync: das eigene Konto erhält seine Zeilen, ein fremdes nichts, nach einer Löschanfrage verschwinden die Daten | Von Hand geprüft, einmalig | Nur mittelbar über den Kontowechsel im Test mit zwei Geräten |
| `CorsTest` (3 Tests): erlaubte Herkunft, fremde Herkunft abgewiesen, Antwort ohne Token mit CORS-Kopfzeile | Nicht ausgeführt, nur gegen nachgebildete Schnittstellen übersetzt | Grün |
| Übrige Spring-Tests, zusammen 161 Testfälle | Nicht ausgeführt | Grün, keiner übersprungen |
| Test mit zwei Geräten | Grün gegen eine vorläufige Nachbildung der API (Node, nicht im Repository), PowerSync 1.31.1 aus npm und PostgreSQL 16 | Grün gegen die echte API (das JAR aus dem Backend-Job), PostgreSQL 17 und PowerSync 1.31.1 als Docker-Image |

Den echten Maven-Build gibt es hier weiterhin nicht, weil Maven Central gesperrt ist. Die Artefakte der CI, darunter das Video des Laufs gegen die echte API, lassen sich hier ebenfalls nicht herunterladen. Ihr Speicher ist gesperrt. Deshalb melden die Jobs ihre Ergebnisse zusätzlich als Hinweise am Lauf. Diese Hinweise sind über die API lesbar.

### Die acht Schritte des Tests

1. Beide Geräte melden sich mit demselben Testkonto an.
2. A legt eine Quest an, sie erscheint auf B.
3. A verliert das Netz.
4. A legt ohne Netz eine Quest an und ändert einen Titel; B hakt dieselbe Quest ab.
5. A ist wieder online: Titel von A und Status von B bleiben beide erhalten.
6. Gleicher Titel, zuerst B ohne Netz, dann A: A gewinnt, obwohl B zuletzt hochlädt.
7. Gleicher Titel, zuerst A, dann B ohne Netz: B gewinnt, weil seine Änderung die spätere ist.
8. B meldet sich ab und mit einem anderen Konto an und sieht nichts; A behält seine Quests.

### Lücken, die dabei gefunden und geschlossen wurden

- **Konflikttest ohne Aussagekraft.** Der Konfliktschritt der ersten Fassung hätte einen Server nicht erkannt, der nach der Reihenfolge der Uploads entscheidet statt nach Feldstempeln. Seit Schritt 6 kommt die ältere Änderung zuletzt an und darf trotzdem nicht gewinnen.
- **Gemeinsamer Verbindungspool im Testaufbau.** Die Netze der beiden Geräte teilten sich einen Pool. Schaltete der Test B ab, riss das auch Verbindungen von A ab. Jetzt hat jedes Gerät seinen eigenen Pool.
- **Docker-Image.** PowerSync 1.32.1 gibt es auf Docker Hub nur als `1.32.1-next`, der erste CI-Lauf brach deshalb ab. Jetzt gilt überall 1.31.1, das neueste stabile Image, mit dem passenden Compiler 0.45.3.
- **Node 22.** Der Compiler der Sync-Regeln nutzt `using`, das Node 22 nicht ausführt. Vitest übersetzt das Paket deshalb für Node 22. Das Projekt bleibt bei Node 22 (ADR 0009). Nur der lokal aus npm gestartete PowerSync-Dienst läuft mit Node 24.
- **Sichere Herkunft.** Im Browser gibt es `crypto.randomUUID` nur unter HTTPS oder `localhost`, deshalb läuft die Web-App im Test unter `localhost`.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt. Die gemeinsame Testbasis der Spring-Tests setzt zusätzlich eine erlaubte Herkunft für `CorsTest`. Die Selbstprobe der Architekturregeln hat zwei Proben mehr, für die neue Regel.

### Aussagekraft

Die Fehler wurden lokal in die Umgebung eingebaut, nicht in den Code. Beide hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Die Nachbildung der API übernimmt jede Änderung in der Reihenfolge der Ankunft und beachtet die Feldstempel nicht | Erkannt in Schritt 6 |
| Der Stream für `quests` hat keinen Kontofilter | Erkannt in Schritt 5: Gerät A zeigte Quests anderer Konten aus früheren Läufen |

Die Feldstempel der echten API sichern weiterhin ihre eigenen Tests aus Schritt 2 ab.

### Bewusste Grenzen von Teil 1

- Nur Web. iOS, Android und die Verschlüsselung mit SQLCipher folgen in Teil 2.
- Anmeldung über den Test-Anmeldedienst statt Supabase.
- PowerSync als selbst betriebene Open Edition statt Cloud.
- Das Abmelden der Testansicht löscht die lokale Datenbank samt Upload-Queue und die Sitzung. Die Geräte-ID bleibt, das Gerät wird beim Server nicht abgemeldet, und ein Rettungspaket bei 409 gibt es noch nicht. Den vollständigen Ablauf nach ADR 0012 bringt Teil 2.
- Das Video aus der Arbeitsumgebung zeigt den Lauf gegen die Nachbildung der API. Das Video gegen die echte API liegt im Artefakt `e2e-zwei-geraete` des CI-Laufs.

## 19. Roadmap-Schritt 3, Teil 2: Abmelden, iOS und Android mit SQLCipher, Anmeldung per E-Mail-Code

Freigegeben am 19. Dezember 2026. Hasan hat die Entscheidungen innerhalb des Konzepts Claude überlassen; sie stehen in ADR 0019, das er am selben Tag als E16 freigegeben hat. Pull Request #3 bringt Teil 2 in vier Abschnitten:

- 2a: Abmelden, Kontowechsel und Rettungspaket nach ADR 0012
- 2b: iOS und Android mit SQLCipher, Android-Bau und Emulator-Test in der CI
- 2c: Anmeldung per E-Mail-Code über Supabase Auth
- 2d: Anleitung für Supabase und PowerSync Cloud in der EU (`docs/betrieb/cloud-einrichtung.md`)

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Löschen nach ADR 0012 | `@shinka/sync`: ein Adapter je Eintrag in `LOCAL_DATA` für Web und iOS/Android, Vermerk `shinka.wipe-pending` mit Fortsetzen beim Start, Schutz vor gemischten Konten |
| Abmelden | Vorher hochladen oder als Datei sichern, dann das Gerät beim Server abmelden und die Sitzung beim Anmeldedienst beenden |
| Rettungspaket | Bei 409 sichert die App Ungesendetes, löscht alles andere und bietet das Paket nach der nächsten Anmeldung desselben Kontos an |
| iOS und Android | `@powersync/react-native` mit op-sqlite und SQLCipher, Schlüssel im Schlüsselbund bzw. Keystore, größere Werte in mit AES-GCM verschlüsselten Dateien, keine Android-Sicherungen, Kennung `app.shinka` |
| Anmeldung | E-Mail-Code über `@supabase/auth-js`, Fehlermeldungen auf Deutsch; der Test-Anmeldedienst bildet die Endpunkte für die Tests nach |
| Testansicht `/sync` | Abmelden mit Rückfrage, Angebot des Rettungspakets, Anzeige der Verschlüsselung, Anmeldung per E-Mail-Code |
| Tests | Browser-Tests `e2e/sign-out.mjs` und `e2e/email-sign-in.mjs` mit gemeinsamem Testaufbau `e2e/harness.mjs`, Emulator-Test in `e2e/android/`, CI-Jobs `android` und `android-e2e` |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 32 Testdateien mit 550 Tests, darunter 53 für `@shinka/sync` und 3 für die App; 14 Architekturregeln, 18 Proben | Grün | Grün |
| Backend: Domäne 91, Datenbankzugriff 31, Spring-Anwendung 161 Testfälle | Domäne und Datenbankzugriff ohne Maven, Spring nicht | Grün, keiner übersprungen |
| Test mit zwei Geräten, 9 Schritte | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Abmelden und Rettungspaket, 9 Schritte | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Anmeldung per E-Mail-Code, 5 Schritte | Grün gegen die Nachbildung der API | Grün gegen die echte API; in beiden Fällen mit der Nachbildung von Supabase Auth im Test-Anmeldedienst |
| Android-Bau mit SQLCipher | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: SQLCipher in `libop-sqlite.so` nachgewiesen, APK 38 MB |
| Android im Emulator mit Android 11 | Nicht ausgeführt | Grün: Anmeldung, SQLCipher laut App aktiv, Datei auf dem Gerät nicht als SQLite lesbar, Quest beim Server, Quest eines zweiten Geräts angekommen, nach dem Abmelden keine Datenbankdatei und keiner der vorher 4 Werte der App |
| iOS | Nicht gebaut | Nicht gebaut |

Die Browser-Tests prüfen am Ende jeweils, dass kein eingetippter Text in den Konsolen der Browser steht. Diese Prüfung ist jeweils der letzte Schritt; die Zahlen oben zählen sie mit.

### Lücken, die dabei gefunden und geschlossen wurden

- **Gesperrtes Löschen im Browser.** Die Worker von PowerSync halten die Datenbank im IndexedDB offen, solange die Seite läuft. Das Löschen wartete deshalb bis zum Zeitlimit, und die Datei blieb. Jetzt lädt die App die Seite neu, und das Fortsetzen beim Start löscht den Rest (ADR 0019, Punkt 3).
- **Gesperrte Knöpfe.** Playwright erkannte `aria-disabled` an den Knöpfen von React Native Web nicht als gesperrt. Jetzt tragen sie `role="button"`.
- **Fehlercodes des Anmeldedienstes.** `@supabase/auth-js` liest den Fehlercode nur, wenn die Antwort die Kopfzeile `x-supabase-api-version` trägt. Dem Test-Anmeldedienst fehlte sie, und die App zeigte bei einem falschen Code die allgemeine statt der passenden Meldung. Jetzt schickt er sie mit.
- **Wackelnder Backend-Test.** Zweimal scheiterte der Backend-Job ohne Änderung am Backend. Seit er gescheiterte Tests als Hinweise meldet (`tools/report-test-failures.py`), ist der Grund bekannt. Der Test zum Abbruch eines Löschlaufs aus Abschnitt 16 schloss die Verbindung des ersten Laufs und löschte sofort erneut. Das Schließen beim Client wartet aber nicht darauf, dass PostgreSQL Transaktion und Sperre beendet. Kam der zweite Versuch zu früh, sah er das Konto noch gesperrt. Im Betrieb kommt der nächste Versuch erst mit dem nächsten Wartungslauf; der Fehler lag nur im Test. Der TypeScript-Job meldet jetzt auch die Zahl seiner Tests.
- **Link beim Start.** Der Emulator-Test öffnete den Link zur Testansicht, während die App noch startete. Der Link ging verloren, und die App blieb auf der Startseite. Jetzt wartet der Test, bis die Startseite steht. Ob auch ein Nutzer betroffen sein kann, dessen Link genau während des Starts ankommt, ist nicht geprüft.
- **Emulator.** Über die fertige Action `ReactiveCircus/android-emulator-runner` fuhr der Emulator in zwei Läufen nicht hoch, weder mit Android 14 noch mit Android 11; die Action wartete jeweils 20 Minuten. Jetzt startet ihn `e2e/android/emulator.sh` selbst und schreibt bei einem Fehlstart auf, woran es liegen kann. So zeigte sich der Grund: Neben den Diensten und ihren Docker-Images blieben 6,8 GB frei, der Emulator verlangte 7,4 GB für seine Datenpartition und beendete sich sofort. Dass auch die Action daran scheiterte, ist wahrscheinlich, aber nicht belegt. Jetzt räumt das Skript große, unnötige Werkzeuge des Runners ab, und die Datenpartition ist 2 statt 4 GB groß.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Der Test mit zwei Geräten nutzt jetzt den gemeinsamen Testaufbau. Seine acht Schritte sind dieselben, dazu kommt die Prüfung der Konsolen. Beim Kontowechsel in Schritt 8 läuft jetzt das vollständige Abmelden.
- `api.test.ts` und `writer.test.ts` haben neue Fälle; die bisherigen sind unverändert.
- `PostgresAccountDeletionTest.loeschtNieInZweiLaeufenZugleichUndGibtDieLoeschungBeimAbbruchFrei` wartet nach dem Abbruch, bis die Sitzung des ersten Laufs aus `pg_stat_activity` verschwunden ist. Erst dann sind Transaktion und Sperre sicher beendet. Danach prüft er wie bisher mit einem einzigen Versuch, dass die Löschung nicht verloren geht. Neu prüft er, dass PostgreSQL die Sitzung innerhalb von fünf Sekunden beendet. Lokal lief der Test danach 300-mal hintereinander grün; den Fehler selbst gab es lokal auch unter Last nicht.

### Aussagekraft

Die Fehler wurden lokal in die Web-App eingebaut. Gegen jeden Bau lief der passende Browser-Test, danach wurde der Code wiederhergestellt. Alle drei Fehler hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Das Abmelden löscht die Datenbank im IndexedDB nicht | Erkannt in Schritt 4 des Tests zum Abmelden: Die Datei des Kontos lag noch im Browser |
| Bei 409 speichert die App kein Rettungspaket | Erkannt in Schritt 7 des Tests zum Abmelden: Das Paket fehlte |
| Beim Abmelden endet die Sitzung beim Anmeldedienst nicht | Erkannt in Schritt 3 des Tests zur Anmeldung per E-Mail-Code |

Der Emulator-Test prüft von außen, was er erwartet, und bricht ab, wenn es vor dem Abmelden gar keine Werte der App gibt. Eine Probe mit eingebautem Fehler gibt es für ihn nicht, weil er hier nicht läuft.

### Bewusste Grenzen von Teil 2

- iOS wird nicht gebaut. Abgesichert ist es nur über die Typprüfung und den Code, den es mit Android teilt.
- Kein echter Supabase-Auth-Server: Die Tests laufen gegen die Nachbildung im Test-Anmeldedienst. Eine Prüfung gegen Supabase folgt, sobald das Projekt besteht.
- Anmeldung mit Apple und Google fehlt noch; sie braucht die Entwicklerkonten.
- Die Tests nutzen PowerSync weiterhin als selbst betriebene Open Edition. Für die Cloud gibt es die Anleitung.
- Wo PostgreSQL und die API im Betrieb laufen, ist offen.
- Die Videos aus der Arbeitsumgebung zeigen die Läufe gegen die Nachbildung der API. Die Videos gegen die echte API liegen im Artefakt `e2e-zwei-geraete` des CI-Laufs.

## 20. Roadmap-Schritt 4, Teil 1: Quest-Liste, Schnellerfassung und Abhaken

Begonnen am 19. Dezember 2026. Vor dem Start hat Hasan vier Fragen entschieden: Status für das Board, Aufteilung in zwei Teile, Sprach-Quests als allgemeine Quests bis Schritt 6 und den Aufwand für XP aus der geplanten Dauer. Sie stehen mit den übrigen Festlegungen in ADR 0020, das Hasan am selben Tag als E17 freigegeben hat. Pull Request #4 bringt Teil 1; Board und Desktop-Ansicht folgen mit Teil 2.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Screens | Tabs Home und Quests, Schnellerfassung als Sheet, Details einer Quest, eigene Anmeldeseite; die Testansicht `/sync` bleibt |
| Konto | Ein Sync-Client für die ganze App (`AccountProvider`), aus der Testansicht herausgelöst, mit unverändertem Verhalten nach ADR 0019 |
| Schnellerfassung | Typerkennung beim Tippen mit Sicherheit und Signalen, Wahl des Bereichs, Lernen aus Korrekturen im Profil, Sätze als `quest_items`, Hinweis bei Sprach-Quests |
| Quest-Liste | Gruppen von Überfällig bis Erledigt, Filter nach Bereich, Abhaken mit Meldung, wiederkehrende Quests springen zum nächsten Termin |
| Abhaken | Ereignis `quest.completed` mit fachlichem Schlüssel je Termin, XP nach geplanter Dauer, Wieder öffnen ohne doppelte XP |
| Details | Titel, Termin und Wiederholung als Text, Priorität, Abhaken, Archivieren und Löschen nach Rückfrage; Sätze werden angezeigt |
| Home | XP und Stufen je Wert aus den Ereignissen |
| Kern und Lenses | Wiederholungsregeln (`packages/core/src/recurrence.ts`), Entwurf und Abhaken ohne UI (`packages/lenses/src/quests.ts`), „bis Freitag“ fällt aus dem Titel |
| Gestaltung | M PLUS 1 in vier Stärken, Siegel in der Mincho-Schrift des Systems, Symbole mit `react-native-svg` |
| Tests | Browser-Test `e2e/quests.mjs`, Emulator-Ablauf `e2e/android/quest-erfassen-und-abhaken.yaml` mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 35 Testdateien mit 591 Tests, darunter 12 für die App, 81 für den Kern und 273 für die Lenses; 14 Architekturregeln, 18 Proben | Grün | Grün, 591 Tests |
| Backend: Domäne 91, Datenbankzugriff 31, Spring-Anwendung 161 Testfälle (unverändert) | Nicht ausgeführt | Grün, keiner übersprungen |
| Quest-Liste und Schnellerfassung, 9 Schritte | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die drei Browser-Tests aus Schritt 3 (9, 9 und 5 Schritte) | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: SQLCipher nachgewiesen, APK 44 MB statt 38 MB, vor allem durch die vier Schriftschnitte |
| Android im Emulator mit dem neuen Ablauf | Nicht ausgeführt | Grün: Quest über die Schnellerfassung erfasst und abgehakt, erledigte Quest und XP-Ereignis in PostgreSQL; die bisherigen Prüfungen ebenfalls grün |
| CI-Workflow und Skript für den Emulator | actionlint und shellcheck ohne Befund | Alle sechs Jobs grün |
| iOS | Nicht gebaut | Nicht gebaut |

### Lücken, die dabei gefunden und geschlossen wurden

- **„bis“ im Titel.** Aus „Winkler Kapitel 6 lesen bis Freitag“ machte die Typerkennung den Titel „Winkler Kapitel 6 lesen bis“. Jetzt fällt ein Verbindungswort vor dem Termin mit ihm weg. Der neue Fall steht im Test der Typerkennung; der feste Testsatz bleibt grün.
- **Schrift.** Der Einstieg von `@expo-google-fonts/m-plus-1` bündelte alle neun Stärken, zusammen etwa 16 MB. Jetzt bindet die App vier Stärken einzeln ein.
- **Eingabefelder auf schmalen Bildschirmen.** Im Browser behielten Eingabefelder ihre Standardbreite und schoben den Knopf daneben aus dem Bild, auf der Anmeldeseite und beim Termin in den Details. Gefunden haben das die Bildschirmfotos bei 390 Pixeln Breite und der neue Browser-Test.
- **Beschriftung der Tabs.** Sie war abgeschnitten, weil die Leiste zu niedrig war; jetzt richtet sie sich nach dem Rand des Geräts.
- **Termin ändern in der Nachbildung der API.** Der neue Browser-Test scheiterte lokal beim Ändern eines Termins: Die Nachbildung entschied je Feld statt je Feldgruppe. Nach dem ersten Feld der Gruppe galten die übrigen als veraltet, und PostgreSQL lehnte die halbe Änderung ab (`quests_due_shape`). Die echte API entscheidet je Gruppe (`FieldWrites`, geprüft durch `FieldMergeTest`). Der Fehler lag nur in der Nachbildung, die nicht im Repository liegt; sie ist korrigiert.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `tools/arch-selftest.mjs`: Die Probe für die Regel `app-logik-ohne-routen` importiert jetzt `../app/sync` statt `../app/index`, weil die Startseite nach `app/(tabs)/` umgezogen ist. Die Regel schlägt weiter an.
- `e2e/harness.mjs` kann ein Szenario auf einer anderen Seite als `/sync` beginnen. Ohne Angabe bleibt es bei `/sync`; die drei bisherigen Tests sind unverändert.
- `packages/lenses/test/capture.test.ts` hat einen neuen Fall; die bisherigen 16 sind unverändert.
- `e2e/android/run.sh` führt nach dem ersten Ablauf den neuen aus und prüft danach PostgreSQL. Die bisherigen Abläufe und Prüfungen sind unverändert.

### Aussagekraft

Die Fehler wurden lokal in die Web-App eingebaut. Gegen jeden Bau lief der neue Browser-Test, danach wurde der Code wiederhergestellt. Alle vier Fehler hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Abhaken schreibt kein Ereignis | Erkannt in Schritt 6: Home zeigte keine XP |
| Eine wiederkehrende Quest springt nicht weiter, sondern ist erledigt | Erkannt in Schritt 6: Die Meldung zum nächsten Termin fehlte |
| Eine Sprach-Quest wird nicht als allgemeine angelegt | Erkannt in Schritt 3: Der Hinweis fehlte, und die Quest ließ sich nicht anlegen |
| Eine Korrektur wird nicht gelernt | Erkannt in Schritt 4: „Rasen düngen“ blieb allgemein |

Für den Emulator-Ablauf gibt es keine Probe mit eingebautem Fehler, weil er hier nicht läuft. Er prüft von außen, dass die erledigte Quest und das XP-Ereignis in PostgreSQL liegen.

### Bewusste Grenzen von Teil 1

- Board, Desktop-Ansicht und Befehlspalette fehlen; sie kommen mit Teil 2 und der Migration V2 für den Status.
- Sätze lassen sich noch nicht einzeln abhaken; das kommt mit den Ansichten der Lenses in Schritt 5.
- Sprach-Quests sind bis Schritt 6 allgemeine Quests.
- Das Vokabular der Typerkennung ist ein Feld: Lernen zwei Geräte ohne Netz gleichzeitig, gewinnt das spätere ganz.
- Im Web lädt die App beim ersten Besuch 7,2 MB Schrift und zeigt bis dahin nur den Hintergrund.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 21. Roadmap-Schritt 4, Teil 2: Board, Desktop-Ansicht und Befehlspalette

Begonnen am 19. Dezember 2026. Hasan hat drei Fragen entschieden: Karten im Browser ziehen und den Status überall in den Details wählen; „Fertig“ ist Abhaken; „Fertig“ zeigt die letzten sieben Tage. Sie stehen mit den übrigen Festlegungen in ADR 0021, das Hasan am 20. Dezember 2026 als E18 freigegeben hat. Pull Request #5 bringt Teil 2.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | Migration V2 mit den Status `active` und `review`, SQL-Prüfung `db/tests/v2_board.sql` |
| Board | Umschalter „Liste“ und „Board“, vier Spalten, wiederkehrende Quests nur in der Liste, „Fertig“ mit sieben Tagen, Ziehen mit der Maus, Status in den Details als Stufen, Aktiv und Review in der Liste |
| Desktop und Tablet | Seitenleiste bzw. schmale Leiste statt Tabs, Liste oder Board neben den Details, Tagesfortschritt, Tastenkürzel J, K, X und Escape |
| Befehlspalette | Strg+K bzw. ⌘K, Anlegen mit Typerkennung samt Vorschlägen und Lernen, Suche nach Quests, Befehle für Ansichten |
| Lenses | Status des Boards und `moveQuest`: „Fertig“ hakt ab, aus „Fertig“ heraus öffnet wieder |
| Tests | Browser-Test `e2e/board.mjs` mit Desktop und Smartphone, Board im Android-Ablauf mit Prüfung in PostgreSQL, Vitest für Board, Tagesfortschritt, Palette und Navigation |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 36 Testdateien mit 617 Tests, darunter 32 für die App und 279 für die Lenses; 14 Architekturregeln, 18 Proben | Grün | Grün, 617 Tests |
| Datenbank: V1 und V2 mit den vier SQL-Prüfungen | Grün gegen PostgreSQL 16; `v2_board.sql` schlägt ohne V2 an | Grün gegen PostgreSQL 17 |
| Backend: Domäne 91, Datenbankzugriff 31, Spring-Anwendung 161 Testfälle (unverändert), Flyway mit V2 | Nicht ausgeführt | Grün, keiner übersprungen |
| Board, Desktop und Befehlspalette, 9 Schritte | Grün gegen die Nachbildung der API | Grün gegen die echte API mit V2 |
| Die vier Browser-Tests aus den Schritten 3 und 4 | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: SQLCipher nachgewiesen, APK 44 MB |
| Android im Emulator mit dem Board | Nicht ausgeführt | Grün: Status „Aktiv“ aus den Details liegt in PostgreSQL; die bisherigen Prüfungen ebenfalls grün |
| CI-Workflow und Skript für den Emulator | actionlint und shellcheck ohne Befund | Alle sechs Jobs grün |
| iOS | Nicht gebaut | Nicht gebaut |

### Lücken, die dabei gefunden und geschlossen wurden

- **Klick nach dem Ziehen.** Im Browser folgte auf das Loslassen ein Klick, der die Details öffnete. Das Board wurde schmaler, und die nächste Spalte lag hinter den Details. Gefunden hat das der neue Browser-Test; jetzt ignoriert das Board diesen Klick.
- **Breiten im Browser.** `flex: 0` mit fester Breite ergab in React Native Web eine Basis von 0 %, und die Liste der geteilten Ansicht war unsichtbar. `maxWidth: undefined` hob die Begrenzung der Seite nicht auf, und das Board blieb 720 Pixel schmal. Gefunden über Bildschirmfotos.
- **Wechsel der Details.** Beim Wechsel der Quest zeigten die Details kurz „Diese Quest gibt es nicht mehr“, bis die Abfrage antwortete. Jetzt warten sie auf ihr Ergebnis (`useRowsState`).
- **Doppeltes Abhaken im Tagesfortschritt.** Ein erneutes Abhaken desselben Termins liegt lokal doppelt vor, bis der Server es verwirft. Der Tagesfortschritt zählt jeden fachlichen Schlüssel einmal; der Fall steht im Vitest-Test.

Für Teil 2 wurden zwei Stücke herausgelöst, ohne ihr Verhalten zu ändern: Die Details sind eine Komponente für den eigenen Screen und die geteilte Ansicht. Das Lernen aus Korrekturen liegt in `apps/app/src/quests/learn.ts`, damit Schnellerfassung und Befehlspalette gleich lernen.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/harness.mjs` und `e2e/recorder.mjs` können einem Gerät eine eigene Fenstergröße geben. Ohne Angabe bleiben es Smartphones wie bisher.
- `e2e/android/quest-erfassen-und-abhaken.yaml` öffnet zusätzlich das Board, und `e2e/android/run.sh` prüft danach den Status. Die bisherigen Schritte und Prüfungen sind unverändert.
- `packages/lenses/test/quests.test.ts` hat sechs neue Fälle; die bisherigen 18 sind unverändert.
- In den Details ersetzen bei einmaligen Quests die Stufen die Knöpfe „Erledigt“ und „Wieder öffnen“. Kein Test nutzte sie; wiederkehrende Quests behalten „Erledigt“.

### Aussagekraft

Die Fehler wurden lokal eingebaut, jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt. Den Fehler in der Datenbank setzte eine Prüfung wie in V1, danach wieder V2. Alle vier hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| „Fertig“ ändert nur den Status, ohne Ereignis | Erkannt in Schritt 6: B zeigte keine XP für Fitness |
| Der Klick nach dem Ziehen öffnet wieder die Details | Erkannt in Schritt 6: Die Spalte „Fertig“ war nicht erreichbar |
| X hakt nicht ab | Erkannt in Schritt 8: Der Bug blieb im Backlog |
| Der Server kennt die Status aus V2 nicht | Erkannt in Schritt 4: B zeigte die Karte nicht unter Aktiv |

### Bewusste Grenzen von Teil 2

- Ziehen gibt es nur mit Maus im Browser; auf Touch-Geräten ändert man den Status in den Details.
- Innerhalb einer Spalte sortiert das Board selbst; eine eigene Reihenfolge der Karten gibt es nicht.
- Die Taste F für Fokus und die Wochenplanung per Drag-and-drop aus dem Konzept fehlen; sie kommen mit Fokus-Sessions und Planung.
- Home bleibt auf dem Desktop einspaltig; das Raster mit Widgets kommt später.
- Die Befehlspalette gibt es nur im Browser.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 22. Roadmap-Schritt 5, Teil 1: Fitness-Lens mit Pausentimer ohne Netz

Begonnen am 20. Dezember 2026. Hasan hat vier Fragen entschieden: erst Fitness, dann Dev; Übungsplan und Sätze je Einheit; Pausentimer in der App ohne Netz; Abschluss per Knopf. Sie stehen mit den übrigen Festlegungen in ADR 0022, das Hasan am 20. Dezember 2026 als E19 freigegeben hat, die Änderung an E17 eingeschlossen. Pull Request #6 bringt Teil 1; am 20. Dezember 2026 waren alle sechs CI-Jobs grün.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenmodell | Neue Elementart `exercise` (`item.exercise.v1`), Sätze als `item.set.v2` mit Einheit und Übung, Migration von Version 1; Kern, Server-Code und Datenbankschema unverändert |
| Lenses | Trainingslogik in `workout.ts`: nächster Satz, „Letztes Mal“, Volumen, Bestleistungen, Stepper, Ereignis „Satz absolviert“; `occurrenceOf` gemeinsam mit dem Abhaken |
| Schnellerfassung | „4x8 mit 80 kg“ legt eine Übung mit vier geplanten Sätzen an statt vier Satz-Zeilen (ADR 0022, Punkt 7) |
| Fitness-Lens | Dauer, Volumen, Sätze; aktueller Satz mit Steppern und „Satz abschließen“; Übungskarten mit Sätzen, „vorher“ und Bestleistung; Übungen anlegen, bearbeiten, entfernen; Zusatzsätze; Volumen im Vergleich; Zusammenfassung und „Training abschließen“ |
| Pausentimer | Pause je Übung, Standard 90 Sekunden, fest am unteren Rand, „+15 s“ und „Weiter“, Ende als Zeitpunkt, Vibration und „Pause vorbei“, eine Pause für die ganze App |
| Trainingsmodus | Bildschirm bleibt auf Smartphone und Tablet an (`expo-keep-awake`), Hinweis nur, wenn es geklappt hat; Android fordert die Berechtigung zum Vibrieren an |
| Liste und Board | „x von y Sätzen“ für die laufende Einheit einer Fitness-Quest |
| Tests | Vitest für Trainingslogik, Pausentimer und Formular, Beispiel-Nutzlasten für beide Schemas, Browser-Test `e2e/fitness.mjs`, Fitness-Lens im Android-Ablauf mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 38 Testdateien mit 671 Tests, darunter 42 für die App, 301 für die Lenses und 173 für die Verträge; 27 Vertragsdateien; 14 Architekturregeln, 18 Proben | Grün | Grün, 671 Tests |
| Datenbank: V1 und V2 mit den vier SQL-Prüfungen (unverändert) | Nicht erneut ausgeführt; kein Schema geändert | Grün gegen PostgreSQL 17 |
| Backend: Parität des Java-Validators mit den neuen Beispiel-Nutzlasten, übrige Testfälle unverändert | Nicht ausgeführt: Hier gibt es kein Maven | Grün: Domäne 91, Datenbankzugriff 31, Spring-Anwendung 181 Testfälle, 20 mehr durch die neuen Beispiel-Nutzlasten; keiner übersprungen |
| Fitness-Lens mit Pausentimer, 10 Schritte | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die fünf Browser-Tests aus den Schritten 3 und 4 | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Android-Bau und Emulator mit der Fitness-Lens | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: APK 44 MB mit SQLCipher; Trainingsmodus, zwei Sätze, Pause bis zum Ende, Sätze und Ereignisse in PostgreSQL, Berechtigung zum Vibrieren; die bisherigen Prüfungen ebenfalls grün |
| CI-Workflow und Skripte für den Emulator | actionlint und shellcheck ohne Befund | Alle sechs Jobs grün im siebten Lauf; die Läufe davor fanden die Lücken unten |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API prüft Nutzlasten nicht gegen die Schemas. In der CI nahm die echte API `item.exercise.v1` und `item.set.v2` an: Im Browser-Test kamen Übungen, Sätze und XP auf dem anderen Gerät an, auf Android lagen beide Sätze mit ihren Ereignissen in PostgreSQL.

### Lücken, die dabei gefunden und geschlossen wurden

- **Wiederkehrende Trainings und der fachliche Schlüssel.** Mit Satz-Zeilen, die bei jeder Einheit wieder abgehakt werden, hätte das Ereignis ab der zweiten Woche denselben Schlüssel getragen. Der Server hätte es verworfen, mit ihm XP und Verlauf. Deshalb ist jeder Satz eine neue Zeile (ADR 0022, Punkt 2).
- **Fortschritt in der Liste.** „x von y erledigt“ hätte Übungen und Sätze aller früheren Einheiten zusammengezählt. Jetzt zählt die Liste bei Fitness-Quests die Sätze der laufenden Einheit.
- **Abgeschnittene Pause.** Auf einem 390 Pixel breiten Smartphone schnitt die Leiste „Pause, danach Bankdrücken, Satz 2“ ab. Der Text steht jetzt in einer eigenen Zeile; gefunden über Bildschirmfotos.
- **Konsolenprüfung mit Ziffern.** Der neue Test merkte sich zunächst auch eingetippte Ziffern wie „6“ als geheim. Diese stehen ohnehin in jedem Protokoll; geprüft werden jetzt Namen wie „Klimmzüge“.
- **Zu frühe Prüfung im neuen Test.** Im ersten CI-Lauf prüfte der Test die Zahl der Sätze sofort nach der Meldung „Training abgeschlossen“. Auf dem langsameren Rechner der CI hatte die Lens die neue Einheit da noch nicht gezeichnet. Jetzt wartet der Test bei jedem Text bis zu fünf Sekunden, bis er passt. Die Fehlerprobe „nächste Einheit beginnt nicht leer“ schlägt damit weiter an.
- **Lange Lens im Emulator.** Im ersten Lauf auf Android fand Maestro den Knopf „Bearbeiten“ nicht, weil er unterhalb des Bildschirms lag; Maestro tippt nur auf sichtbare Elemente. Im zweiten Lauf scrollte der Ablauf bis zum Knopf, der dann am unteren Rand unter der Navigationsleiste von Android lag: Der Tipp traf „Zurück“, und die Liste erschien. Jetzt scrollt der Ablauf jedes Element zur Mitte, bevor er tippt. Im dritten Lauf war die Pause von 3 Sekunden schon vorbei, bevor Maestro nach dem Tippen wieder auf den Bildschirm sah. Jetzt läuft nach Satz 1 die Pause von 90 Sekunden für „+15 s“ und „Weiter“; erst danach setzt der Ablauf sie auf 3 Sekunden und wartet nach Satz 2 auf „Pause vorbei“. Alle Läufe zeigten zugleich, dass der Trainingsmodus auf Android greift: „Bildschirm bleibt an“ stand auf dem Bildschirm.
- **Prüfung der Berechtigung.** Im vierten Lauf bestand der Ablauf auf Android, und Sätze wie Ereignisse lagen in PostgreSQL. Die Prüfung der Berechtigung zum Vibrieren meldete trotzdem einen Fehler: `grep -q` beendete in der Pipe `adb` vorzeitig, und `pipefail` wertete das als Fehlschlag. Jetzt liest das Skript die Ausgabe erst ganz und prüft dann `android.permission.VIBRATE: granted=true`.
- **Abmelden in der Testansicht unter der Navigationsleiste.** Im fünften Lauf bestanden alle Prüfungen der Fitness-Lens; danach scheiterte das Abmelden in der Testansicht `/sync`. Mit der vierten Quest aus dem neuen Ablauf war die Ansicht länger geworden, und „Abmelden“ endete unter der Navigationsleiste von Android, auch für einen Menschen schwer zu treffen. Die Testansicht endet jetzt um den unteren Rand des Geräts höher (`useSafeAreaInsets`), und der Ablauf scrollt den Knopf zur Mitte. Im Browser ist der Rand 0, dort ändert sich nichts; die Browser-Tests mit der Testansicht laufen lokal weiter grün.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `packages/lenses/test/quests.test.ts`: Die Fälle zur Schnellerfassung erwarten statt vier Satz-Zeilen eine Übung mit vier Sätzen; die Grenze von 20 Sätzen ist weiter geprüft. Neu ist ein Fall für Körpergewicht.
- `e2e/quests.mjs` erwartet in der Zeile von Bankdrücken „0 von 4 Sätzen“ statt „0 von 4 erledigt“, weiter mit vier geplanten Sätzen.
- `e2e/android/quest-erfassen-und-abhaken.yaml` erwartet bei Kniebeugen ebenso „0 von 3 Sätzen“ und trainiert danach mit der Fitness-Lens. `e2e/android/run.sh` prüft zusätzlich Sätze, Ereignisse und die Berechtigung zum Vibrieren.
- In den Details steht bei Fitness-Quests die Lens statt der Liste „Elemente“. Andere Quests zeigen ihre Elemente wie bisher.
- `e2e/android/abgleich-und-abmelden.yaml` scrollt „Abmelden“ zur Mitte, bevor es tippt. Die Prüfungen danach sind unverändert.

### Aussagekraft

Die Fehler wurden lokal eingebaut, jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Alle fünf hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Die Pause endet nie von selbst | Erkannt in Schritt 4: „Pause vorbei“ erschien nicht |
| Ein Satz wird ohne Ereignis gespeichert | Erkannt in Schritt 6: B zeigte keine 25 XP für Fitness |
| Die Liste nimmt den falschen Tag als Einheit | Erkannt in Schritt 6: B zeigte nicht „5 von 5 Sätzen“ |
| Schon der allererste Satz einer Übung gilt als Bestleistung | Erkannt in Schritt 3: Die Lens meldete „Neue Bestleistung“ statt „+5 XP Fitness“ |
| Die Lens nimmt bei wiederkehrenden Trainings heute statt des fälligen Termins als Einheit | Erkannt in Schritt 7: Nach „Training abschließen“ standen weiter „5 von 5“ Sätze da |

### Bewusste Grenzen von Teil 1

- Der Pausentimer läuft nur in der App. Sperrbildschirm, Live Activity und Mitteilungen im Hintergrund kommen später.
- RPE, Kampagnenziel, Muskelgruppen und der Progressionsvorschlag aus dem Prototyp fehlen.
- Ein abgeschlossener Satz lässt sich nicht zurücknehmen oder korrigieren.
- Für Verlauf und Bestleistungen liest die Lens alle Sätze des Kontos.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 23. Roadmap-Schritt 5, Teil 2: Dev-Lens und Fokus-Session

Begonnen am 20. Dezember 2026. Hasan hat drei Fragen entschieden: Story Points pro Quest; die Fokus-Session für alle Quests, in der Dev-Lens oben; bei wiederkehrenden Dev-Quests beginnen die Schritte nach jedem Termin wieder offen, XP gibt es je Schritt einmal. Sie stehen mit den übrigen Festlegungen in ADR 0023, das Hasan am 21. Dezember 2026 als E20 freigegeben hat. Pull Request #7 bringt Teil 2; am 20. Dezember 2026 waren alle sechs CI-Jobs grün.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenmodell | Keine neuen Schemas: Die Lens nutzt `quest.dev.v1`, `item.step.v1`, `item.bug.v1`, `dev.step_completed` und `focus.session_completed` aus E5; Kern, Server-Code und Datenbankschema unverändert |
| Lenses | `workflow.ts`: Ereignis „Schritt erledigt“, Heatmap über 16 Wochen mit Stufen, Story Points der Woche; `focus.ts`: Ereignis der Fokus-Session ohne XP |
| Dev-Lens | Pipeline wie bisher oben; Branch, PR, Umgebung und Story Points als Chips mit Formular; „x von y Schritten“ und Story Points der Woche; Schritte anlegen, abhaken, entfernen; Bugs mit Schwere und Schritten zum Nachstellen, behoben und wieder offen; Aktivitäts-Heatmap. Ab 600 Pixel Breite Spalten, darunter Tabs |
| Fokus-Session | 25 oder 50 Minuten für jede Quest, eine Session für die ganze App, Pause und Weiter, Ende als Zeitpunkt, „Beenden“ zählt die gelaufenen ganzen Minuten, Vibration am Ende, „Heute im Fokus“; auf dem Desktop die Taste F |
| Wiederkehrende Quests | Nach einem erledigten Termin beginnen die Schritte von Dev- und Ritual-Quests wieder offen (ADR 0023, Punkte 3 und 13) |
| Liste und Board | „x von y Schritten · n offene Bugs“ für Dev-Quests; die Meta-Zeile der Liste darf zweizeilig werden |
| Tests | Vitest für Lens-Logik, Fokus-Rechnung, Formular, Beschriftungen, Schreiben beim Abhaken und Zurücksetzen; Browser-Test `e2e/dev.mjs`; Dev-Lens im Android-Ablauf mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 40 Testdateien mit 692 Tests, darunter 57 für die App, 307 für die Lenses und 173 für die Verträge; 27 Vertragsdateien; 14 Architekturregeln, 18 Proben | Grün | Grün, 692 Tests |
| Datenbank: V1 und V2 mit den vier SQL-Prüfungen (unverändert) | Nicht erneut ausgeführt; kein Schema geändert | Grün gegen PostgreSQL 17 |
| Backend (unverändert) | Nicht ausgeführt: Hier gibt es kein Maven | Grün: Domäne 91, Datenbankzugriff 31, Spring-Anwendung 181 Testfälle; keiner übersprungen |
| Dev-Lens und Fokus-Session, 11 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die sechs Browser-Tests aus den Schritten 3 bis 5 | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Android-Bau und Emulator mit der Dev-Lens | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im zweiten Lauf: APK 44 MB mit SQLCipher; Dev-Lens mit Schritt, Bug und kurzer Fokus-Session, Schritt, Ereignis und Bug in PostgreSQL, keine Fokus-Session festgehalten; die bisherigen Prüfungen ebenfalls grün. Der erste Lauf fand die Lücke unten |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Alle sechs Jobs grün im zweiten Lauf; der Browser-Job brauchte 8 Minuten |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API prüft Nutzlasten nicht gegen die Schemas. In der CI nahm die echte API Schritte, Bugs, beide Ereignisse und die geänderte Nutzlast der Quest an: Im Browser-Test kam alles auf dem anderen Gerät an, mit 80 XP und 6 Aktivitäten; auf Android lagen Schritt, Ereignis und Bug in PostgreSQL.

### Lücken, die dabei gefunden und geschlossen wurden

- **Uhr mit veralteter Zeit.** Der neue Browser-Test fand beim Start der Fokus-Session „25:18“ statt „25:00“: Die Ansicht rechnete im ersten Bild mit der Zeit ihres letzten Ticks. Die Restzeit kann jetzt nie größer sein als zu Beginn des laufenden Abschnitts, auch nicht nach „Weiter“.
- **XP-Prüfung beim Tippen.** Zuerst las die Lens aus einer Abfrage, ob ein Schritt seine XP schon hatte. Nach schnellem Tippen hätte sie einen älteren Stand sehen können. Jetzt fragt sie die lokale Datenbank im Moment des Tippens; gefunden bei der Durchsicht, bevor ein Test fehlschlug.
- **Zurücksetzen nur, wo entschieden.** Das Zurücksetzen der Schritte galt im ersten Entwurf für alle wiederkehrenden Quests. Entschieden ist es für Dev-Quests und, nach ADR 0013, für Rituale; andere Lenses bleiben unverändert.
- **Quest des zweiten Geräts unterhalb des Bildschirms.** Im ersten CI-Lauf bestanden auf Android die Dev-Lens und ihre Prüfung in PostgreSQL. Danach scheiterte der Ablauf „Abgleich vom Server und Abmelden“: Mit der Dev-Quest standen fünf Quests in der Testansicht `/sync`, und die Quest des zweiten Geräts lag als letzte unterhalb des Bildschirms. Der Ablauf wartete nur, ohne zu scrollen. Jetzt scrollt er zu ihr und wartet dabei weiter bis zu 90 Sekunden.
- **Bildschirmfotos.** Auf dem Smartphone war „2 offene Bugs“ in der Liste abgeschnitten; die Meta-Zeile darf jetzt zweizeilig werden. Außerdem standen die Story Points doppelt da, abgehakte Schritte hatten kein Häkchen, und das × kurzer Bugs stand mitten in der Zeile. Die Heatmap bekam deutlichere Stufen, Seitenleiste und Kopf der Quests nennen die Taste F.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `apps/app/test/fitness.test.ts` nahm für die Beschriftung „1 von 4 erledigt“ eine Dev-Quest als Beispiel für „andere Quests“. Dev-Quests zeigen jetzt Schritte (ADR 0023, Punkt 12). Der Fall prüft „1 von 4 erledigt“ nun mit einer allgemeinen und einer Ritual-Quest und zusätzlich „1 von 4 Schritten“ für eine Dev-Quest.
- `e2e/android/quest-erfassen-und-abhaken.yaml` hat nach der Fitness-Lens einen Abschnitt für die Dev-Lens; die Schritte davor sind unverändert. `e2e/android/run.sh` prüft zusätzlich Schritt, Ereignis und Bug in PostgreSQL.
- `e2e/android/abgleich-und-abmelden.yaml` scrollt zur Quest des zweiten Geräts, statt nur zu warten, bis sie zu sehen ist. Geprüft wird weiter, dass sie innerhalb von 90 Sekunden erscheint.
- Die Details zeigen bei Dev-Quests die Lens statt der Liste „Elemente“; die Fokus-Aktion steht in den Details jeder Quest.

### Aussagekraft

Die Fehler wurden lokal eingebaut, jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Alle fünf hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Jeder Haken bringt XP, nicht nur der erste | Erkannt in Schritt 3: Beim zweiten Haken kam „+20 XP Development“ statt „seine XP gab es schon“ |
| Nach einem erledigten Termin bleiben die Haken stehen | Erkannt in Schritt 9: Die nächste Einheit zeigte „2 von 2 Schritten“ |
| „Beenden“ hält die geplanten statt der gelaufenen Minuten fest | Erkannt in Schritt 8: Nach Sekunden hieß es „Beendet nach 25 Min.“ |
| Liste und Board zählen Bugs als Schritte | Erkannt in Schritt 6: B zeigte nicht „1 von 3 Schritten · 1 offener Bug“ |
| Ein zweites F startet eine neue Session | Erkannt in Schritt 8: Statt „Fokus läuft schon bei …“ kam eine neue Session |

### Offene Punkte

- Die Pausenuhr der Fitness-Lens aus Teil 1 hat dieselbe Ursache wie die Fokus-Uhr oben: Beim Start einer Pause kann sie für ein Bild eine zu große Restzeit zeigen. Nicht geändert, weil das außerhalb dieses Teils liegt; die Korrektur wäre eine Begrenzung in `remainingSeconds`.

### Bewusste Grenzen von Teil 2

- Keine Anbindung an GitHub oder GitLab; PR-Status, CI und Commits fehlen.
- Die Fokus-Session läuft nur in der App. Sperrbildschirm, Live Activity, Mitteilungen und Pomodoro-Zyklen kommen später. Wird die App beendet, ist eine laufende Session verloren.
- Schritte lassen sich nicht umbenennen oder umsortieren, Bugs nicht bearbeiten.
- Fokus-Sessions speisen noch keine Personalisierung.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 24. Roadmap-Schritt 6, Teil 1: Sprach-Lens mit frei angelegten Sprachen und FSRS

Begonnen am 22. Dezember 2026. Hasan hat vier Fragen entschieden: Schritt 6 in drei Teilen, die Sprache zuerst; eine neue Sprache über ein Formular, zu dem die Schnellerfassung führt; die tägliche Quest hakt sich selbst ab, sobald das Tagespensum geschafft ist, danach ist eine Bonusrunde möglich; ein Stapel je Sprache, Themen als Tags. Sie stehen mit den übrigen Festlegungen in ADR 0024, das Hasan am 22. Dezember 2026 als E21 freigegeben hat. Pull Request #8 bringt Teil 1; am 22. Dezember 2026 waren im dritten Lauf alle sechs CI-Jobs grün.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenmodell | Migration V3 mit `languages`, `vocab_templates`, `vocab_entries`, `cards` und `review_logs`; Löschvermerke für die vier Tabellen mit Feldern, das Lernprotokoll nur anhängend; Schemas `vocab.template.v1` und `vocab.entry.v1` mit Fixtures; fünf Streams in PowerSync, Publikation und Rechte |
| Server | Der Upload prüft Vorlagen und Einträge gegen die neuen Schemas und hängt Bewertungen idempotent an; `GET /v1/account/export/vocabulary` liefert die Vokabeln als CSV (E14) |
| Lenses und FSRS | Vorlagen je Sprache aus dem Konzept, Formular „Sprache anlegen“, Zuordnung in der Schnellerfassung; Tagesplan mit Geschwisterregel, Pensum, Tagesziel, Bonusrunde, Prognose und Stufen; Eintippen mit Normalisierung, Varianten und Tippfehlern |
| App | Formular „Sprache anlegen“ und „Sprache bearbeiten“; die Sprach-Lens mit Ring, Karteikarte, vier Stufen mit Abständen, Eintippen, Systemfenster mit Bonusrunde, Prognose, Wortschatz mit Suche, Tags und Stufen, Einträge anlegen, bearbeiten und löschen; die tägliche Quest hakt sich selbst ab; Liste und Board zeigen „x fällig · y neu“; Schnellerfassung und Befehlspalette ordnen Sprach-Quests ihrer Sprache zu |
| Tests | Vitest für Vorlagen, Plan, Eintippen, Schreiben und Beschriftungen; SQL-Prüfung `v3_language.sql`; JUnit für Upload und CSV; Browser-Test `e2e/language.mjs`; Sprach-Lens im Android-Ablauf mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 43 Testdateien mit 759 Tests, darunter 73 für die App, 319 für die Lenses, 36 für `@shinka/srs`, 53 für `@shinka/sync` und 192 für die Verträge; 29 Vertragsdateien; OpenAPI gültig mit der bekannten Warnung; 14 Architekturregeln, 18 Proben | Grün | Grün, 759 Tests |
| Datenbank: V1 bis V3 in eine leere Datenbank, dann die fünf SQL-Prüfungen | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Backend: Domäne mit den neuen Fällen für Vorlagen, Einträge und Bewertungen | 93 Testfälle grün mit einem Ersatz für JUnit, ohne Maven | Grün, 93 Testfälle |
| Backend: Datenbankzugriff und Spring-Anwendung, darunter der CSV-Export gegen PostgreSQL und die API von Upload bis CSV | Nicht ausgeführt: Hier gibt es kein Maven. Der Datenbankzugriff wurde nur übersetzt; die beiden SQL-Abfragen des Exports liefen von Hand gegen PostgreSQL 16 und in der Nachbildung der API im Browser-Test | Grün im zweiten Lauf: Datenbankzugriff 32, Spring-Anwendung 199 Testfälle, keiner übersprungen. Der erste Lauf fand die Lücke bei den bestehenden Tests unten |
| Sprach-Lens, 11 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API, die dafür den JSON- und den CSV-Export nachbildet | Grün gegen die echte API, auch der CSV-Export |
| Die sieben Browser-Tests aus den Schritten 3 bis 5 | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Android-Bau und Emulator mit der Sprach-Lens | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im dritten Lauf: APK 44 MB mit SQLCipher; Sprache aus der Schnellerfassung, ein Eintrag und eine bewertete Karte; Sprache, tägliche Quest, Karten, Bewertung und Ereignis in PostgreSQL; die bisherigen Prüfungen ebenfalls grün. Der zweite Lauf fand die Lücke mit der Tastatur unten |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Alle sechs Jobs grün im dritten Lauf; der Browser-Job brauchte gut 10 Minuten |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API prüft Nutzlasten nicht gegen die Schemas, und ihren CSV-Export habe ich der Java-Klasse nachgebaut. In der CI nahm die echte API Sprache, Vorlage, Einträge, Karten und Bewertungen an: Im Browser-Test kamen sie auf dem anderen Gerät an, die CSV stimmte Zeichen für Zeichen, und auf Android lagen Sprache, Quest, Karten und Bewertung in PostgreSQL.

### Lücken, die dabei gefunden und geschlossen wurden

- **Zeitpunkte von PowerSync.** FSRS verlangt ISO 8601 mit „T“ und Zone. PowerSync liefert Zeitpunkte vom Server je nach Spalte mit Leerzeichen, sechs Nachkommastellen oder „+00“; das Board normalisierte sie deshalb schon. Die Sprach-Lens tut das jetzt auch, bevor sie plant, und übergeht unlesbare Bewertungen, statt abzustürzen. Gefunden bei der Durchsicht; Chrome liest die Formate auch ohne, deshalb prüft das ein Vitest-Fall.
- **Lint der React-Regeln.** `Date.now()` beim Zeichnen und ein `setState` in einem Effekt fielen im ersten `pnpm verify` auf. Die Zeit liest die Lens jetzt erst beim Tippen; die lokale Liste neuer Bewertungen wird beim nächsten Speichern bereinigt.
- **Bestätigung beim Hinzufügen.** „Gespeichert“ erschien nur bei geschlossenem Formular, obwohl es für den nächsten Eintrag offen bleibt. Gefunden beim Schreiben des Android-Ablaufs; die Bestätigung steht jetzt auch über dem offenen Formular.
- **Tastatur nach dem Speichern.** Im zweiten CI-Lauf fand der Android-Ablauf die Bestätigung nicht: Nach dem Speichern sprang der Fokus ins erste Feld, auf dem Telefon ging die Tastatur wieder auf und verdeckte die Hälfte der Lens. Den Fokus setzt die Lens jetzt nur im Browser, wo man mit der Tastatur gleich weitertippt. Außerdem scrollt der Ablauf in der Liste zur täglichen Quest, die unter „Wiederkehrend“ unterhalb des Bildschirms stehen kann.
- **CSV im Browser-Test.** `Response.text()` entfernt das Byte Order Mark; der Test liest die Datei deshalb als Bytes, sonst hätte er ein fehlendes BOM nicht bemerkt.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `db/tests/v1_sync.sql` erwartet elf statt sieben Tabellen mit Feldstempeln: sieben aus V1, vier aus V3.
- `packages/sync/test/migration.ts` liest alle Migrationen in der Reihenfolge ihrer Version statt nur V1. Es liest nur `CREATE TABLE` und bricht deshalb ab, sobald eine Migration `ALTER TABLE … ADD COLUMN` nutzt, statt eine Spalte zu übersehen.
- `AccountData.fillEveryTable` füllt auch die neuen Tabellen, weil der Test der Kontolöschung in jeder Tabelle eines Kontos Zeilen verlangt.
- `PostgresUploadTest.kenntNurTabellenUndSpaltenDesSchemas` erwartete „Sprachtabellen kommen mit einem späteren Schritt“, also keine Tabelle `languages`. Mit V3 gibt es sie; der Fall prüft jetzt, dass `languages` bekannt ist, dass `review_logs.reviewed_at` den Typ `timestamptz` hat und dass eine Tabelle, die es nicht gibt, unbekannt bleibt. Gefunden im ersten CI-Lauf; die übrigen 31 Fälle des Datenbankzugriffs waren darin schon grün, darunter der neue CSV-Export gegen PostgreSQL.
- `e2e/quests.mjs` wartet bei „20 Kanji wiederholen“ auf den neuen Hinweis `capture-language-needed` statt auf `capture-pending-lens` und prüft zusätzlich seinen Text. Die Quest entsteht weiterhin als allgemeine.
- `e2e/android/quest-erfassen-und-abhaken.yaml` hat nach der Dev-Lens einen Abschnitt für die Sprach-Lens; die Schritte davor sind unverändert. `e2e/android/run.sh` prüft zusätzlich Sprache, tägliche Quest, Karten, Bewertung und Ereignis in PostgreSQL.

### Aussagekraft

Die Fehler wurden lokal eingebaut, jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Fünf von sechs hat der Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Die tägliche Quest hakt sich nicht selbst ab | Erkannt in Schritt 9: B zeigte die Quest nicht für morgen |
| Akzente zählen beim Eintippen | Erkannt in Schritt 6: „arbol“ galt als Tippfehler und zählte als Schwer |
| Je Karte zählt nur die letzte Bewertung | Erkannt in Schritt 8: A zählte nach dem Abgleich nicht alle Bewertungen |
| Die tägliche Quest lässt sich von Hand abhaken | Erkannt in Schritt 4: Der Hinweis fehlte |
| Bewertung ohne Ereignis | Erkannt in Schritt 8: Beim Server fehlten die Ereignisse zu den Bewertungen |
| Zeitpunkte aus der Datenbank ohne Normalisierung an FSRS | Nicht erkannt: Chrome liest die Formate von PowerSync auch so. Die Normalisierung schützt Umgebungen, die das nicht tun; geprüft durch Vitest |

### Offene Punkte

- An einem Tag ohne fällige und ohne neue Karten bleibt die tägliche Quest offen, weil das Ziel eine Bewertung verlangt; danach steht sie als überfällig in der Liste, bis wieder gelernt wird. Das folgt aus der Entscheidung zu Punkt 3; ob sie an solchen Tagen ohne XP auf den nächsten Tag springen soll, ist eine fachliche Frage.
- Die Pausenuhr der Fitness-Lens kann beim Start einer Pause für ein Bild eine zu große Restzeit zeigen (Abschnitt 23); weiterhin nicht geändert.
- Eintippen wurde auf Android nicht geprüft; der Emulator-Ablauf bewertet eine Karteikarte.

### Bewusste Grenzen von Teil 1

- Die Wissens-Lens kommt mit Teil 2; Lückentext, Hörverständnis, Multiple Choice, Zuordnen und der Import aus CSV mit Teil 3.
- Felder einer Vorlage lassen sich nicht bearbeiten, eine Sprache nicht löschen; Ziel, Niveau, Lerntage und ein Tagespensum in Minuten fehlen.
- Persönliche FSRS-Parameter, tatsächliche gegen Ziel-Behaltensquote, Lernzeit pro Woche und das Gesamtbild aller Sprachen fehlen.
- Keine eigenen Schriften je Schriftsystem und kein Combo-Zähler; Arabisch zeichnet das System.
- Den Export bietet die App noch nicht an; die API liefert ihn.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 25. Roadmap-Schritt 6, Teil 2: Wissens-Lens mit Quellen, Zeitleiste und Verknüpfungen

Begonnen am 22. Dezember 2026. Hasan hat vier Fragen entschieden: eine Zeitleiste aus eigenen Einträgen, denen sich Erkenntnisse zuordnen lassen; XP nur für Erkenntnisse, je 15 KNW; Lesefortschritt in Seiten, wenn die Seitenzahl bekannt ist, sonst in Prozent; Verknüpfungen mit Teilfragen und Erkenntnissen, und jede Teilfrage zeigt, wie viele Erkenntnisse sie stützen. Sie stehen mit den übrigen Festlegungen in ADR 0025, das Hasan am 22. Dezember 2026 als E22 freigegeben hat. Pull Request #9 bringt Teil 2; am 22. Dezember 2026 waren alle sechs CI-Jobs grün, der Emulator-Job im zweiten Versuch, beim Commit mit den Ergebnissen der CI alle im ersten.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenmodell | Migration V4: Tags an Erkenntnissen (`notes.tags`) und die Tabelle `note_links` mit genau einem Ziel, Fremdschlüsseln mit Konto, Kaskade, Löschvermerken und Schutz vor Wiederauferstehung; neue Schemas `item.source.v2`, `item.subquestion.v2` und `item.timeline_entry.v1` mit Fixtures; Stream in PowerSync, Publikation und Leserecht |
| Server | `note_links` mit der Konfliktregel Feld für Feld; sonst nichts Neues, weil Upload, Export und Kontolöschung jede Tabelle eines Kontos von selbst erfassen |
| Lenses | Lesefortschritt in Seiten oder Prozent, Stepper, Meldungen, Mittel und Meta-Zeile, Jahre auch vor Christus, Sortierung der Zeitleiste, das Ereignis je Erkenntnis; die Schnellerfassung legt bei „Buch … lesen 450 Seiten“ die Quelle mit an |
| App | Die Wissens-Lens mit Forschungsfrage, Teilfragen, Erkenntnissen, Quellen und Zeitleiste, Tabs auf dem Smartphone und zwei Spalten ab 600 Pixel Breite; Verknüpfungen in beide Richtungen; „liest du gerade“; Liste und Board zeigen „x von y Teilfragen · z % gelesen“; die Vorschau der Schnellerfassung zeigt die Quelle |
| Tests | Vitest für Regeln, Schemas, Formulare und Schreiben; SQL-Prüfung `v4_knowledge.sql`; JUnit für den Upload gegen PostgreSQL; Browser-Test `e2e/knowledge.mjs`; Wissens-Lens im Android-Ablauf mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 45 Testdateien mit 815 Tests, darunter 88 für die App, 331 für die Lenses, 36 für `@shinka/srs`, 53 für `@shinka/sync` und 221 für die Verträge; 32 Vertragsdateien; OpenAPI gültig mit der bekannten Warnung; 14 Architekturregeln, 18 Proben | Grün | Grün, 815 Tests |
| Datenbank: V1 bis V4 in eine leere Datenbank, dann die sechs SQL-Prüfungen | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Backend: Domäne | 93 Testfälle grün mit JUnit 5.9 aus den Paketen des Systems, ohne Maven | Grün, 93 Testfälle |
| Backend: Datenbankzugriff, darunter der neue Fall für Erkenntnisse, Verknüpfungen und Löschvermerke sowie Export und Kontolöschung mit `note_links` | 33 Testfälle grün, ebenfalls mit JUnit 5.9 ohne Maven, gegen PostgreSQL 16 | Grün, 33 Testfälle |
| Backend: Spring-Anwendung | Nicht ausgeführt: Hier gibt es kein Maven; gegen nachgebaute Schnittstellen übersetzt sie nicht | Grün, 225 Testfälle, keiner übersprungen. Die 26 neuen sind die Fälle der Schema-Parität für die drei neuen Schemas |
| Wissens-Lens, 10 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die acht Browser-Tests aus den Schritten 3 bis 6, Teil 1 | Grün gegen die Nachbildung der API | Grün gegen die echte API; der Browser-Job brauchte gut 11 Minuten |
| Android-Bau und Emulator mit der Wissens-Lens | Nicht ausgeführt: Hier gibt es kein Android SDK. Die Abfrage aus `run.sh` lief von Hand gegen Daten aus dem Browser-Test | Grün im zweiten Versuch: APK 44 MB mit SQLCipher; Recherche aus der Schnellerfassung, Teilfrage, zehn Seiten und eine Erkenntnis; Quelle, Erkenntnis mit Tag, Verknüpfung und Ereignis in PostgreSQL; die bisherigen Prüfungen ebenfalls grün. Der erste Versuch scheiterte vorher in der Sprach-Lens, siehe „Offene Punkte“ |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Alle sechs Jobs grün, der Emulator-Job im zweiten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API prüft Nutzlasten nicht gegen die Schemas. In der CI nahm die echte API die neuen Versionen der Quellen und Teilfragen und die Einträge der Zeitleiste an: Im Browser-Test kamen sie auf dem anderen Gerät an, und auf Android lagen Quelle, Erkenntnis und Verknüpfung in PostgreSQL.

### Lücken, die dabei gefunden und geschlossen wurden

- **Zyklus zwischen zwei Dateien.** `research.ts` holte seine Typen aus `index.ts`, das `research.ts` wieder ausgibt; die Architekturprüfung fand den Zyklus. Die Schemas der Zeilen stehen jetzt in `items.ts`, wie bei der Sprach-Lens in `vocab.ts`.
- **Eingabe weg beim Weiterlesen.** In der ersten Fassung baute sich das Formular „Erkenntnis festhalten“ neu auf, sobald eine andere Quelle „liest du gerade“ trug; ein halb getippter Text wäre verloren gegangen. Gefunden beim Durchsehen; jetzt folgt das Formular dem Vorschlag nur, solange niemand selbst eine Quelle gewählt hat, und behält den Text.
- **Formulare leerten sich auch bei einem Fehler.** Jetzt meldet jede Änderung, ob sie gelang, und nur dann leert sich das Formular.
- **Chips zu breit für die Spalte.** Auf dem Desktop ragten lange Chips über den Rand der Karte; gefunden auf einem Bildschirmfoto. Sie sind jetzt höchstens so breit wie ihre Zeile.
- **Reihenfolge der Erkenntnisse.** Nach `created_at` sortiert, hätten zwei Geräte verschieden sortiert: Lokal steht dort die Zeit des Geräts im ISO-Format, nach dem Abgleich die des Servers in anderer Schreibweise. Die Lens sortiert nach der UUIDv7 der Notiz, die beim Anlegen entsteht.
- **Prüfung über Kontogrenzen.** Ein eingebauter Fehler im Fremdschlüssel der Erkenntnis fiel zuerst nicht auf, weil der Fall im SQL-Test schon am Ziel scheiterte. Der Test prüft jetzt jede Richtung einzeln.
- **Spalten erst nach dem Messen.** Die Lens kennt ihre Breite erst nach dem ersten Messen und zeigt bis dahin Tabs, wie die Dev-Lens. Der Browser-Test prüfte die Spalten auf dem Desktop sofort nach dem Öffnen. Im Lauf zum Commit mit der Freigabe (51137613414) war er einmal schneller als das Messen und scheiterte in Schritt 5; in den beiden Läufen davor nicht. Er wartet jetzt bis zu fünf Sekunden auf die Spalten; der eingebaute Fehler „Tabs auf dem Desktop“ fällt weiterhin auf, lokal erneut geprüft.
- **Nachbildung der API.** Sie setzte bei einer geänderten Nutzlast die Version nicht neu, anders als `JdbcRowStore`; das ist angeglichen. Die App schickt die Version beim Ändern nicht mehr selbst mit, wie die übrigen Lenses.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `db/tests/v1_sync.sql` erwartet zwölf statt elf Tabellen mit Feldstempeln: dazu `note_links` aus V4.
- `packages/sync/test/migration.ts` brach bei `ALTER TABLE … ADD COLUMN` ab, damit keine Spalte übersehen wird. V4 ergänzt so `notes.tags`; das Skript liest solche Spalten jetzt ein. Eine andere Änderung mit `ALTER TABLE` als neue oder gelöschte Bedingungen bricht weiter ab.
- `AccountData.fillEveryTable` füllt auch `note_links`, weil der Test der Kontolöschung in jeder Tabelle eines Kontos Zeilen verlangt.
- `e2e/android/quest-erfassen-und-abhaken.yaml` hat nach der Sprach-Lens einen Abschnitt für die Wissens-Lens; die Schritte davor sind unverändert. `e2e/android/run.sh` prüft zusätzlich Quelle, Erkenntnis, Verknüpfung und Ereignis in PostgreSQL.

### Aussagekraft

Die Fehler wurden lokal eingebaut, die der App jeweils gegen einen eigenen Bau des Browser-Tests, die der Migration gegen eine eigene Datenbank; danach wurde der Code wiederhergestellt.

Alle sieben Fehler in der App hat der Browser-Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Erkenntnis ohne Ereignis | Erkannt in Schritt 7: Beim Server fehlten die Ereignisse |
| Verknüpfung zweier Erkenntnisse nur auf einer Seite sichtbar | Erkannt in Schritt 8 |
| Eine Quelle mit Erkenntnissen lässt sich entfernen | Erkannt in Schritt 9 |
| Zeitleiste in der Reihenfolge des Anlegens | Erkannt in Schritt 4: 1933 stand vor 1919 |
| Tabs auch auf dem Desktop | Erkannt in Schritt 5 |
| „liest du gerade“ an der ersten statt an der zuletzt geänderten Quelle | Erkannt in Schritt 3 |
| Beim Ändern verschwinden alle Verknüpfungen und kommen neu angelegt zurück | Erkannt in Schritt 9: Beim Server standen doppelt so viele Löschvermerke |

Alle zehn Fehler in der Migration hat `v4_knowledge.sql` erkannt, zwei davon zusätzlich `v1_sync.sql`: Teilfrage ohne Kaskade, Erkenntnis ohne Kaskade, Verknüpfung ohne Ziel, auf sich selbst, ohne Löschvermerk, gelöschte Verknüpfung kommt zurück, Tags als Objekt und je ein Fremdschlüssel ohne Konto für Erkenntnis, Ziel-Erkenntnis und Teilfrage.

### Offene Punkte

- Fortschritt, Titel und Seitenzahl einer Quelle stehen zusammen in ihrer Nutzlast. Ändern zwei Geräte ohne Netz dieselbe Quelle, gewinnt die spätere Änderung als Ganzes, auch wenn das andere Gerät weiter gelesen hatte (ADR 0025, Folgen).
- Aus Teil 1 unverändert: Die tägliche Sprach-Quest bleibt an Tagen ohne fällige und neue Karten offen; ob sie dann ohne XP auf den nächsten Tag springen soll, ist eine fachliche Frage. Die Pausenuhr der Fitness-Lens kann für ein Bild eine zu große Restzeit zeigen. Eintippen ist auf Android nicht geprüft.
- **Ein wackliger Lauf auf Android.** Beim Commit, der ADR 0024 als E21 freigab, scheiterte der Emulator-Job einmal (Lauf 51001971035) an einer Prüfung aus Schritt 5: „2 von 3 Sätzen“ war nicht zu sehen. Der Commit änderte nur Dokumente; derselbe Job lief im zweiten Versuch grün, ebenso alle Läufe davor und danach. Geändert habe ich nichts.
- **Ein zweiter wackliger Lauf auf Android.** Im ersten Versuch für Pull Request #9 (Lauf 51120530173) blieb die App nach dem Tipp auf „Zurück“ in den Details der Sprach-Quest; der Ablauf fand danach die Zeile in der Liste nicht. Die Schritte dort sind seit Teil 1 unverändert und liefen in allen Läufen davor grün; der zweite Versuch war grün, samt dem neuen Abschnitt der Wissens-Lens. Zwei solche Fälle an verschiedenen Stellen sprechen für ein Zeitproblem des langsamen Emulators: Ein Tipp oder eine Anzeige kommt gelegentlich zu spät an. Geändert habe ich nichts. Wiederholt es sich, sollte der Ablauf nach jedem Wechsel des Screens warten, bis der neue Screen steht, bevor er weitertippt.

### Bewusste Grenzen von Teil 2

- Die Phasen Sammeln, Lesen und Synthese, XP für Teilfragen und fertige Quellen, markierte Stellen einer Primärquelle als eigenes Feld und ein Graph aller Verknüpfungen fehlen (ADR 0025).
- Eine Serifenschrift des Systems statt Shippori Mincho.
- Drei Spalten gibt es nicht: Der Detailbereich ist höchstens 720 Pixel breit.
- Lückentext, Hörverständnis, Multiple Choice, Zuordnen und der Import aus CSV kommen mit Teil 3.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 26. Roadmap-Schritt 6, Teil 3: Übungsformen und Import aus CSV

Begonnen am 22. Dezember 2026. Hasan hat vier Fragen entschieden: Die Übungsform wählt man oben in der Lens, und eine Karte, zu der die Form nicht passt, kommt als Karteikarte. Eine Karte, die man per Multiple Choice oder Zuordnen wiedererkennt, ist für heute erledigt und bringt 1 LNG; ihr Plan bleibt. Die Lücke im Lückentext findet die App selbst, eckige Klammern legen sie fest. Der Import liest Spalten wie der Export und überspringt Wörter, die es schon gibt. Die Entscheidungen stehen mit den übrigen Festlegungen in ADR 0026, das Hasan am 22. Dezember 2026 als E23 freigegeben hat. Pull Request #10 bringt Teil 3. Im ersten Lauf der CI (51175812395) waren fünf von sechs Jobs grün; der Emulator-Job scheiterte nach dem neuen Abschnitt an einer Stelle, an der er schon einmal gescheitert war. Den daraufhin angepassten Ablauf konnte die CI erst am 24. Dezember 2026 ausführen: Vom 22. Dezember, 23:06 Uhr, an startete GitHub keine Jobs mehr, mit der Meldung „The job was not started because recent account payments have failed or your spending limit needs to be increased“. Das Gratis-Kontingent für private Repositories, 12 $ oder etwa 2.000 Minuten im Monat, war nach 66 Läufen im Dezember aufgebraucht. Hasan hat das Repository am 24. Dezember öffentlich gemacht; dort kosten die normalen Runner nichts. Vorher habe ich das Repository mit allen 82 Commits auf Schlüssel, Passwörter und persönliche Daten durchsucht und nur Testwerte gefunden. Im Lauf 51186793571 waren dann alle sechs Jobs grün.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Domäne | Ereignis `language.card_recognized` mit Schlüssel je Karte und Tag und 1 LNG; der Tagesplan nimmt heute wiedererkannte, schon gelernte Karten heraus; Lücke, Antworten für Multiple Choice und Runde fürs Zuordnen in `@shinka/srs`; Import aus CSV in `@shinka/lenses`; Schema mit Fixtures |
| Server | Die Vorlage des neuen Schlüssels in `DedupKeys`; das Schema lädt der Server von selbst. Keine Migration |
| App | Leiste der Übungsformen; Lückentext; Hören mit `expo-speech`; Multiple Choice; Zuordnen; Ring und XP-Zeile zählen Wiedererkennen; „Aus CSV importieren“ mit `expo-document-picker`, Vorschau und Fortschritt; im Formular ein Hinweis zu den Klammern |
| Tests | Vitest für Lücke, Antworten, Runde, Plan, Import, Ereignis, XP und die Formen je Karte; JUnit `DedupKeysTest`; Browser-Test `e2e/language-exercises.mjs`; Hören im Android-Ablauf mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 48 Testdateien mit 856 Tests, darunter 97 für die App, 341 für die Lenses, 49 für `@shinka/srs`, 82 für den Kern und 229 für die Verträge; 33 Vertragsdateien; OpenAPI gültig mit der bekannten Warnung; 14 Architekturregeln, 18 Proben | Grün | Grün, 856 Tests |
| Datenbank: V1 bis V4 unverändert in eine leere Datenbank, dann die sechs SQL-Prüfungen | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Backend: Domäne, darunter der neue Fall für den Schlüssel des Wiedererkennens | 94 Testfälle grün mit JUnit 5.9 aus den Paketen des Systems, ohne Maven | Grün, 94 Testfälle |
| Backend: Datenbankzugriff | 33 Testfälle grün, ebenfalls ohne Maven, gegen PostgreSQL 16 | Grün, 33 Testfälle |
| Backend: Spring-Anwendung | Nicht ausgeführt: Hier gibt es kein Maven; gegen nachgebaute Schnittstellen übersetzt sie nicht | Grün, 232 Testfälle, keiner übersprungen. Die 7 neuen sind die Fälle der Schema-Parität für `event.language.card_recognized.v1` |
| Übungsformen und Import, 10 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die neun Browser-Tests aus den Schritten 3 bis 6, Teil 2 | Grün gegen die Nachbildung der API, darunter `e2e/language.mjs` unverändert | Grün gegen die echte API; der Browser-Job brauchte gut 12 Minuten |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: APK 44 MB mit SQLCipher |
| Emulator mit Hören | Nicht ausgeführt | Rot im ersten Lauf, siehe unten. Mit dem angepassten Ablauf grün, samt der neuen Prüfung in PostgreSQL: Bewertungen per Karteikarte und per Hören mit Ereignis |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Der neue Browser-Test lief als eigener Schritt |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API prüft Nutzlasten nicht gegen die Schemas und kennt keine Schlüssel-Vorlagen. In der CI nahm die echte API das neue Ereignis samt Schlüssel an: Im Browser-Test lagen beim Server vier Ereignisse mit den erwarteten Schlüsseln, und das andere Gerät zeigte 18 XP.

### Der Emulator-Job im ersten Lauf

Der Ablauf bestand alles bis einschließlich des neuen Abschnitts: Leiste, „Anhören“ statt des Worts, „comer“ getippt, „Nicht ganz · zählt als Nochmal“ und „2 Bewertungen heute · +4 XP Languages“. Danach tippte er auf „Zurück“, doch die App blieb in den Details der Sprach-Quest; der nächste Schritt wischte in den Details nach unten und fand die Zeile der Liste nicht. Die Prüfungen von `run.sh` in PostgreSQL liefen deshalb nicht, auch nicht die neue für die Bewertung per Hören.

Genau so scheiterte schon der erste Versuch für Pull Request #9 (Abschnitt 25), damals ohne den neuen Abschnitt. In den übrigen Abschnitten wartet der Ablauf nach „Zurück“, bis die Liste etwas zeigt; nur hier wischt er sofort weiter. Vermutlich brach dieses Wischen den Tipp ab, weil die App ihn noch nicht verarbeitet hatte; die Sprach-Lens rechnet nach jeder Bewertung den Plan aller Karten neu. Belegen kann ich das nicht: Die Bildschirmfotos von Maestro liegen in den Artefakten der CI, und deren Speicher ist aus der Arbeitsumgebung nicht erreichbar.

Der Ablauf wartet jetzt vor dem Tipp, bis nichts mehr scrollt, und danach, bis die Details geschlossen sind, bevor er weiter wischt (Commit 80cb1d7). Bleibt die App wieder in den Details, meldet er das an dieser Stelle. Im Lauf vom 24. Dezember 2026 kam er damit durch.

### Lücken, die dabei gefunden und geschlossen wurden

- **„Anhören“ ließ sich nicht antippen.** In der ersten Fassung lag der Knopf in der Karte, die selbst ein Knopf zum Umdrehen ist und bei jeder anderen Form als der Karteikarte gesperrt war; damit galt auch „Anhören“ als gesperrt. Gefunden durch den Browser-Test. Jetzt ist die Karte nur bei der Karteikarte ein Knopf.
- **Antwortfeld breiter als das Telefon.** Auf einem Bildschirmfoto in Smartphone-Größe ragte das Feld für die Antwort über den Rand, „Prüfen“ war nicht zu sehen. Im Browser hat ein Eingabefeld eine Mindestbreite aus seinem Inhalt; das galt schon für „Eintippen“ aus Teil 1. Die Browser-Tests merkten es nicht, weil Playwright auch einen Knopf außerhalb des Bildes klickt. Behoben: Das Feld darf schmaler werden.
- **Formatierung.** Ich hatte die geänderten Dateien einmal mit Prettier in dessen Standard formatiert, der nicht der des Repositorys ist; dabei wurde auch eine unveränderte Datei umgebrochen. Das ist zurückgenommen: Unveränderter Code steht wie vorher, die unveränderte Datei ist unberührt.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `packages/core/test/xp.test.ts` zählt das neue Ereignis mit; die erwarteten LNG steigen um 1.
- `e2e/android/quest-erfassen-und-abhaken.yaml` hat nach der bewerteten Karte einen Abschnitt für Hören mit einer falschen Antwort; die Zeile „1 fällig · 0 neu“ in der Liste bleibt, weil „Nochmal“ die Karte heute fällig hält. Beim Tipp auf „Zurück“ aus der Sprach-Lens wartet der Ablauf jetzt vorher und nachher (siehe oben); sonst sind die Schritte unverändert. `e2e/android/run.sh` erwartet zusätzlich die Bewertung per Hören samt Ereignis.
- `.github/workflows/ci.yml` führt `e2e/language-exercises.mjs` nach dem Test der Wissens-Lens aus und nimmt sein Protokoll in die Hinweise bei Fehlern auf.
- `e2e/language.mjs` ist unverändert: Die Kennung `language-typing` trägt jetzt „Eintippen“ in der Leiste.

### Aussagekraft

Die Fehler wurden lokal eingebaut, die der App jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Alle acht Fehler in der App hat der Browser-Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Eine falsche Wahl stellt die Karte nicht zurück | Erkannt in Schritt 7: Statt „casa“ kam wieder „árbol“ |
| Ein falsches Paar zählt als Wiedererkennen | Erkannt in Schritt 8: „Passt nicht“ fehlte |
| Die Stimme liest ohne Sprache vor | Erkannt in Schritt 6 |
| Der Import überspringt keine Wörter, die es schon gibt | Erkannt in Schritt 3: Der zweite Import zeigte „6 neu“ |
| Wiedererkennen ohne fachlichen Schlüssel | Erkannt in Schritt 10: Beim Server fehlten die Schlüssel |
| Lückentext findet keine Lücke | Erkannt in Schritt 5 |
| Eine wiedererkannte Karte bleibt heute im Plan | Erkannt in Schritt 8: „casa“ stand in der Runde |
| Wiedererkennen bringt kein LNG | Erkannt in Schritt 10: Das andere Gerät zeigte nicht 18 XP |

Vitest erkannte sieben weitere eingebaute Fehler: eine wiedererkannte Karte bleibt fällig, Wiedererkennen neuer Karten zählt, Doppelte und andere Sprachen werden importiert, Multiple Choice auch für neue Karten, 2 statt 1 LNG und Wiedererkennen ohne Prüfung auf ein früheres. JUnit erkannte eine falsche Vorlage des Schlüssels in `DedupKeys`.

### Offene Punkte

- **Import auf dem Telefon nicht geprüft.** Die Dateiauswahl von Android und iOS lässt sich im Emulator-Ablauf nicht sicher bedienen; den Import prüfen Vitest und der Browser-Test. Dass `expo-document-picker` und `expo-speech` im Android-Bau stecken, zeigt der Emulator-Ablauf nur indirekt: Ohne sie ließe sich die Sprach-Lens nicht öffnen.
- **Ob die Stimme hörbar spricht, prüft kein Test.** Der Browser-Test fängt ab, was vorgelesen würde, samt Sprache; im Emulator gibt es keine Prüfung des Tons.
- Eine getippte Antwort ist auf Android jetzt über Hören geprüft; „Eintippen“ selbst nutzt dasselbe Feld, ist dort aber weiterhin nicht eigens geprüft.
- **Das Repository ist öffentlich.** Seit dem 24. Dezember 2026 kann jeder Code, Doku und die Protokolle der CI lesen. Echte Geheimnisse dürfen deshalb nie ins Repository, auch nicht in die CI-Protokolle; die Werte in Workflow und Tests sind reine Testwerte. Commits, die nur Doku ändern, tragen „[skip ci]“, damit die CI nur läuft, wenn sich Code ändert.
- Aus den Teilen 1 und 2 unverändert: Die tägliche Sprach-Quest bleibt an Tagen ohne fällige und neue Karten offen. Ändern zwei Geräte ohne Netz dieselbe Quelle, gewinnt die spätere Änderung als Ganzes. Die Pausenuhr der Fitness-Lens kann für ein Bild eine zu große Restzeit zeigen. Der wacklige Lauf in Schritt 5 (Abschnitt 25) kam nicht wieder.

### Bewusste Grenzen von Teil 3

- Vorlesen auf der Karteikarte, die Wahl einer Stimme, Ziel, Lerntage und Serie je Sprache, das Gesamtbild aller Sprachen und eigene Schriften fehlen (ADR 0026).
- Multiple Choice und Zuordnen gibt es nur für Karten, die schon gelernt sind.
- Der Import ändert keine bestehenden Einträge und liest keine Anki-Pakete.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 27. Roadmap-Schritt 7, Teil 1: Home mit Tagesepisode

Begonnen am 24. Dezember 2026. An diesem Tag hat Hasan angewiesen, ohne Rückfragen weiterzuarbeiten und bei jeder Wahl die empfohlene Möglichkeit zu nehmen. So sind alle Entscheidungen in ADR 0027 getroffen, sie gelten als E24. Die wichtigsten: Episode 1 ist der Tag des ersten Eintrags. Der Titel entsteht aus Stichwörtern der Quests des Tages. Hauptquest ist die offene Quest von heute mit der höchsten Priorität. Ein Rasttag ist ein Ereignis ohne Schlüssel, bei dem je Tag die letzte Änderung gilt. Home hat eine, zwei oder drei Spalten, je nach Breite neben der Navigation. Pull Request #11 bringt Teil 1; im ersten Lauf der CI (51627305686) waren alle sechs Jobs grün.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Domäne | Ereignis `rhythm.rest_day_set` ohne fachlichen Schlüssel und ohne XP; im Kern `restDaysOf` (je Tag die letzte Änderung), `dayRecordsOf` für die Serie und `ACTIVITY_EVENT_TYPES`; Schema mit Fixtures |
| Server | Der neue Typ in `DedupKeys` mit leerer Vorlage; das Schema lädt der Server von selbst. Keine Migration |
| App | Home mit Kopf („第N話“, Datum, Episodentitel, Begrüßung), Hauptquest mit Stufe auf dem Board und Fortschritt, Nebenquests, Wochenrhythmus mit Rasttag und Serie, Balance der Woche, nächsten Terminen und Stufen; eine, zwei oder drei Spalten; ein Plus für die Schnellerfassung auf dem Smartphone. Quests und ihre Zählung liest ein Provider um die Tabs einmal für Quests und Home; der Knopf oben in den Details heißt „Zurück“ |
| Tests | Vitest für Rasttag, Episode, Titel, Reihenfolge des Tages, Rhythmus, Balance, Termine und Spalten; JUnit `DedupKeysTest`; Browser-Test `e2e/home.mjs`; ein Rasttag im Android-Ablauf mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 49 Testdateien mit 888 Tests, darunter 116 für die App, 341 für die Lenses, 87 für den Kern und 237 für die Verträge; 34 Vertragsdateien; OpenAPI gültig; 14 Architekturregeln, 18 Proben | Grün | Grün, 888 Tests |
| Datenbank: V1 bis V4 unverändert in eine leere Datenbank, dann die SQL-Prüfungen | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Backend: Domäne, darunter der neue Fall für den Rasttag | 95 Testfälle grün mit JUnit aus den Paketen des Systems, ohne Maven | Grün, 95 Testfälle |
| Backend: Datenbankzugriff | 33 Testfälle grün, ebenfalls ohne Maven, gegen PostgreSQL 16 | Grün, 33 Testfälle |
| Backend: Spring-Anwendung | Nicht ausgeführt: Hier gibt es kein Maven | Grün, 239 Testfälle, keiner übersprungen. Die 7 neuen sind die Fälle der Schema-Parität für `event.rhythm.rest_day_set.v1` |
| Home, 8 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die zehn Browser-Tests aus den Schritten 3 bis 6 | Grün gegen die Nachbildung der API, alle unverändert | Grün gegen die echte API; der Browser-Job brauchte gut 11 Minuten |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: APK 44 MB mit SQLCipher |
| Emulator mit Rasttag | Nicht ausgeführt | Grün, samt der neuen Prüfung in PostgreSQL: der Rasttag von heute als Ereignis ohne Schlüssel |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Der neue Browser-Test lief als eigener Schritt |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API prüft Nutzlasten nicht gegen die Schemas und kennt keine Schlüssel-Vorlagen. In der CI nahm die echte API die Rasttage ohne Schlüssel an: Im Browser-Test lagen beim Server erst einer, dann zwei, und die Vorwoche mit vier erledigten Quests und einem Rasttag nahm sie ebenfalls an. Auf Android kam der Rasttag genauso an.

### Lücken, die dabei gefunden und geschlossen wurden

- **Die Zahl der Sätze kam zu spät.** In der ersten Fassung las Home Quests und Zählung mit eigenen Abfragen, zusätzlich zum Quest-Screen. Der unveränderte Browser-Test der Quest-Liste scheiterte daraufhin dreimal von drei Läufen in Schritt 2: Er liest die Zeile von „Bankdrücken“ gleich nach dem Erfassen und fand „Fitness“ und „morgen“, aber nicht „0 von 4 Sätzen“. Gemessen erschien die Zahl etwa 250 ms nach der Zeile, mit dem Stand von `main` nach 3 bis 8 ms. Ohne die doppelte Zählung auf Home kam sie wieder sofort.
  - Ein erster Versuch ließ Home im Hintergrund ruhen (`<Activity>` von React). Dann zeigte Home beim Wechsel kurz den alten Stand, und die Tests der Dev- und der Wissens-Lens scheiterten, weil sie die XP gleich nach dem Wechsel lesen. Diesen Weg habe ich verworfen.
  - Jetzt liest ein Provider um die Tabs Quests und Zählung einmal für beide. Die Zahl erscheint wieder nach 5 bis 13 ms, und alle elf Browser-Tests sind unverändert grün.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `packages/core/test/xp.test.ts` zählt einen Rasttag mit; die erwarteten XP bleiben gleich.
- `e2e/android/quest-erfassen-und-abhaken.yaml` scrollt auf Home zu den Stufen, die jetzt unter den Widgets des Tages stehen, und prüft dort dieselben 10 XP wie vorher. Neu sind die Episode, ein Rasttag samt Text des Rhythmus und der Titel „Rasttag“. `e2e/android/run.sh` erwartet zusätzlich das Ereignis des Rasttags ohne Schlüssel.
- `.github/workflows/ci.yml` führt `e2e/home.mjs` nach dem Test der Übungsformen aus und nimmt sein Protokoll in die Hinweise bei Fehlern auf.
- Die Browser-Tests der Schritte 3 bis 6 sind unverändert. Sie lesen die Stufen weiter über `home-xp-*` und `home-overall` und melden sich über `sign-out` ab; diese Kennungen sind geblieben.

### Aussagekraft

Die Fehler wurden lokal eingebaut, die der App jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Alle sechs Fehler in der App hat der Browser-Test erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| „Heute als Rasttag eintragen“ schreibt nichts | Erkannt in Schritt 5: Der Knopf blieb „Heute als Rasttag eintragen“ |
| Die Hauptquest nach dem Titel statt nach der Priorität | Erkannt in Schritt 2: Hauptquest war „Kniebeugen“ |
| Überall nur eine Spalte | Erkannt in Schritt 1: Auf dem Desktop standen die Widgets untereinander |
| Ein Tippen auf eine Quest öffnet nichts | Erkannt in Schritt 3 |
| Die Episode zählt Ereignisse nicht mit | Erkannt in Schritt 8: „第1話“ statt „第11話“ |
| Der Knopf erkennt den eingetragenen Rasttag nicht | Erkannt in Schritt 5 |

Vitest erkannte 16 weitere eingebaute Fehler: Im Kern gewinnt die frühere Änderung, ein Gleichstand bleibt offen, der Rasttag bringt XP, zählt als Aktivität oder bekommt einen Schlüssel. In der App zählt der Rasttag nicht für die Woche, die Episode beginnt bei 0, der Titel vergisst abgehakte Quests, die Balance zählt alle Wochen, Füllwörter stehen im Titel, heutige Quests gelten als Termine, drei Spalten kommen zu früh oder zu spät, der Rasttag gilt für den Tag in UTC, verpasste Tage sehen aus wie heute und die Priorität zählt nicht. JUnit erkannte eine Vorlage mit Schlüssel für den Rasttag in `DedupKeys`, im neuen Fall und im Abgleich mit den exportierten Vorlagen.

### Offene Punkte

- **Episodentitel aus Stichwörtern.** Das erste Wort, das kein Füllwort ist, trifft meist das Thema, nicht immer: Aus „Mama anrufen“ wird „Mama“. Ein besserer Titel bräuchte mehr Sprachwissen.
- **Schrift des Titels.** Shippori Mincho B1 liefert die App nicht mit. Auf Android steht der Titel in der Serifenschrift des Systems, auf iOS in Hiragino Mincho, im Browser in Shippori Mincho B1, wenn sie installiert ist.
- **Quests ohne Termin** erscheinen nicht auf Home. Ob das für Hasans Alltag passt, zeigen die vier Wochen Nutzung nach Schritt 7.
- Aus Schritt 6 unverändert: Die tägliche Sprach-Quest bleibt an Tagen ohne fällige und neue Karten offen. Ändern zwei Geräte ohne Netz dieselbe Quelle, gewinnt die spätere Änderung als Ganzes. Die Pausenuhr der Fitness-Lens kann für ein Bild eine zu große Restzeit zeigen.

### Bewusste Grenzen von Teil 1

- Das Raster auf dem Desktop lässt sich noch nicht anpassen: keine drei Größen, kein Verschieben, Ausblenden oder Anheften. Abhaken auf Home und die Tastenkürzel dort fehlen ebenfalls; das bringt Teil 2.
- Keine Systemhinweise und keine Reihenfolge, die sich selbst anpasst.
- Keine Einstellungen für Intensität, Wochenziel und Namen; sie kommen mit dem Profil.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 28. Roadmap-Schritt 7, Teil 2: Raster, Abhaken und Tastenkürzel auf Home

Begonnen am 24. Dezember 2026, entschieden wie Teil 1 nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0028, E25). Die wichtigsten Punkte:

- Das Raster steht in einer eigenen Spalte des Profils statt in den Einstellungen. Dort hätte ein Gerät, das ohne Netz ein Wort lernt, das Raster eines anderen Geräts überschrieben.
- Widgets füllen Zeilen wie in CSS Grid.
- Anpassen geht nur auf dem Desktop, ausgeblendet gilt überall.
- Abhaken auf Home wirkt wie in der Liste.
- J/K, X und F gelten wie in den Quests; F öffnet die Quest, damit die Uhr zu sehen ist.

Pull Request #12 bringt Teil 2. Erst im sechsten Lauf der CI (51650057169) waren alle sechs Jobs grün; der Browser-Job war es in jedem Lauf, der Emulator-Job scheiterte vorher viermal: einmal am Ablauf selbst, dreimal an Tipps, die mit Teil 1 wirkten (siehe unten).

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | Migration V5: `profiles.home_layout` (jsonb), nur ein Objekt oder `NULL` |
| Synchronisierung | Die Spalte in den Tabellen der App; der Server liest Spalten aus dem Schema und braucht keine Änderung |
| App | Raster mit Zeilen und den Größen S, M und L; „Layout anpassen“ auf dem Desktop mit „Nach vorn“, „Nach hinten“, „Größe“, „Ausblenden“ und „Standard wiederherstellen“; Leiste der ausgeblendeten Widgets auf allen Geräten; „Abhaken“ an der Hauptquest und Haken an den Nebenquests mit Meldung; J/K, X, F, Enter und Escape im Browser |
| Tests | Vitest für Lesen, Anpassen, Zeilen, Breiten und Speichern des Rasters; SQL-Prüfung für V5; Browser-Test `e2e/home-layout.mjs`; im Android-Ablauf eine Quest, die auf Home erfasst und abgehakt wird, mit Prüfung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 50 Testdateien mit 897 Tests, darunter 125 für die App; 34 Vertragsdateien; OpenAPI gültig; 14 Architekturregeln, 18 Proben | Grün | Grün, 897 Tests |
| Datenbank: V1 bis V5 in eine leere Datenbank, dann die SQL-Prüfungen samt `v5_home_layout.sql` | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Backend: Domäne und Datenbankzugriff | Domäne 95 und Datenbankzugriff 33 Testfälle grün, ohne Maven; der Datenbankzugriff gegen V1 bis V5 | Grün, 95 und 33 Testfälle |
| Backend: Spring-Anwendung | Nicht ausgeführt: Hier gibt es kein Maven | Grün, 239 Testfälle, keiner übersprungen; Flyway spielt V5 ein |
| Raster, Abhaken und Tastenkürzel, 9 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API, in allen vier Läufen, die nicht abgebrochen wurden |
| Die elf Browser-Tests aus den Schritten 3 bis 7, Teil 1 | Grün gegen die Nachbildung der API, `e2e/home.mjs` mit dem angepassten Schritt 1 | Grün gegen die echte API; der Browser-Job brauchte gut 10 Minuten |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: APK 44 MB mit SQLCipher |
| Emulator mit Abhaken auf Home | Nicht ausgeführt | Im sechsten Lauf grün, auch beim erneuten Start desselben Jobs, samt der neuen Prüfung in PostgreSQL: Rasttag ohne Schlüssel und die auf Home abgehakte Quest mit Ereignis. Vorher viermal rot, siehe unten |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Der neue Browser-Test lief als eigener Schritt |
| iOS | Nicht gebaut | Nicht gebaut |

Für die lokalen Browser-Tests lief V5 auch in der Datenbank der Nachbildung. In der CI nahm der echte Server das Raster an, auch das Zurücksetzen auf `NULL` (Schritt 9 von `e2e/home-layout.mjs`).

Nach den Läufen mit eingebauten Fehlern lehnte der lokale PowerSync-Dienst neue Verbindungen ab („queue_overflow“, HTTP 429), und elf der zwölf Browser-Tests scheiterten beim Abgleich. Nach einem Neustart der lokalen Dienste liefen alle zwölf grün. Das betraf nur die Arbeitsumgebung; in der CI startet jeder Lauf frische Dienste.

### Der Emulator-Job

| Lauf | Commit | Ergebnis des Emulator-Jobs |
| --- | --- | --- |
| 51640210703 | 3bd09d9 | Rot im Abschnitt der Wissens-Lens: „Buch Clean Code lesen 300 Seiten“ nicht gefunden. Der neue Abschnitt auf Home samt Abhaken war bestanden |
| 51643168223 | 55ad22f | Rot im Abschnitt der Dev-Lens: Nach „Bug anlegen“ gab es keinen Bug. Erneut gestartet rot im Abschnitt der Fitness-Lens: Nach „Zurück“ fehlte die Zeile mit „2 von 3 Sätzen“ |
| 51646907775 | 81a28c2 | Rot: Nach „Zurück“ aus den Details war „Zurück“ nach 15 Sekunden noch zu sehen, trotz Warten vor dem Tipp |
| 51650057169 | 6fe5455 | Grün, erneut gestartet ebenfalls grün |

Zwei Läufe brach ein späterer Push ab. Zum Vergleich habe ich den Emulator-Job von `main` mit Teil 1 (51631011354) zur selben Zeit noch einmal gestartet; er war wieder grün.

- **Erster Lauf, Ursache gefunden.** Die neue Quest der Wissens-Lens hat keinen Termin und steht deshalb nach ihrem Titel oben in der Gruppe „Ohne Termin“. Der Ablauf suchte sie nur nach unten. Durch die auf Home abgehakte Quest war die Liste eine Zeile länger und stand weiter unten; die neue Zeile lag über dem Bildschirm, wie der Text auf dem Bildschirm zeigte. Der Ablauf sucht jetzt erst ganz oben, dann nach unten.
- **Die übrigen drei, Ursache nicht belegt.** Alle drei Male wirkte ein Tipp in den Details einer Quest nicht, an Stellen, die im ersten Lauf und mit Teil 1 grün waren. Der Text auf dem Bildschirm war jedes Mal leer, wohl weil uiautomator nichts liefert, solange sich etwas bewegt. Wie seit Abschnitt 26 bei der Sprach-Lens wartet der Ablauf jetzt vor „Zurück“ aus Fitness- und Dev-Lens und vor „Bug anlegen“, bis nichts mehr scrollt, und prüft nach „Zurück“, dass die Details zu sind. Der vierte Lauf scheiterte trotzdem an dieser Prüfung.
- **Mehr Belege beim nächsten Mal.** `run.sh` hält bei einem Fehler jetzt die Elemente laut Maestro fest, wenn uiautomator nichts liefert, dazu Hinweise auf eine hängende App und das Fenster im Fokus.
- **Offen bleibt,** ob Teil 2 die App auf Android träger macht oder ob die Läufe zufällig rot waren. Mit Teil 1 war der Emulator-Job dreimal von drei grün, mit Teil 2 zweimal von sechs, davon zweimal von drei mit den Wartezeiten.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/home.mjs` prüfte in Schritt 1, dass Hauptquest, Rhythmus und Termine auf dem Desktop in drei festen Spalten nebeneinander stehen. Seit dem Raster stehen sie in Zeilen: Hauptquest (M) und Rhythmus (S) nebeneinander, die Termine (S) darunter. Der Test prüft genau das, samt Breiten.
- `apps/app/test/home.test.ts` prüfte, dass jede der festen Spaltenaufteilungen jedes Widget genau einmal zeigt. Diese Aufteilungen gibt es nicht mehr; der Test prüft dasselbe jetzt für die Zeilen des Rasters bei einer, zwei und drei Spalten.
- `e2e/android/quest-erfassen-und-abhaken.yaml` erfasst nach dem Rasttag auf Home eine Quest und hakt sie dort ab; `e2e/android/run.sh` erwartet sie zusätzlich in PostgreSQL. Im Abschnitt der Wissens-Lens sucht der Ablauf die neue Quest jetzt erst ganz oben in der Liste und dann nach unten, statt nur nach unten. Vor „Zurück“ aus Fitness- und Dev-Lens und vor „Bug anlegen“ wartet er, bis nichts mehr scrollt, und nach „Zurück“ prüft er zusätzlich, dass die Details zu sind (siehe oben). Die Prüfungen selbst sind unverändert; bei einem Fehler hält `run.sh` jetzt mehr fest.
- `.github/workflows/ci.yml` führt `e2e/home-layout.mjs` nach dem Test von Teil 1 aus und nimmt sein Protokoll in die Hinweise bei Fehlern auf.

### Aussagekraft

Die Fehler wurden lokal eingebaut, die der App jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Alle acht Fehler in der App hat der Browser-Test `e2e/home-layout.mjs` erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Anpassen auch auf dem Smartphone | Erkannt in Schritt 1 |
| „Abhaken“ zeigt die Meldung, erledigt aber nichts | Erkannt in Schritt 3: B zeigte weiter „Steuer abgeben“ |
| X ohne Wirkung | Erkannt in Schritt 4: keine Meldung |
| Die Auswahl rückt nach dem Abhaken nicht nach | Erkannt in Schritt 4 |
| F startet Fokus, öffnet die Quest aber nicht | Erkannt in Schritt 5 |
| „Größe“ ohne Wirkung | Erkannt in Schritt 6: „Größe M“ statt „Größe L“ |
| Ausgeblendetes nur auf dem Desktop ausgeblendet | Erkannt in Schritt 7: B zeigte die Stufen |
| „Standard wiederherstellen“ speichert ein Objekt statt `NULL` | Erkannt in Schritt 9 |

Vitest erkannte zehn weitere: Fehlende Widgets kommen nicht dazu, Verschieben zählt Ausgeblendetes mit, die Größe springt von L auf M, auf dem Tablet belegt M beide Spalten, eine Zeile gilt zu früh als voll, Breiten ohne Lücke, das Raster landet in den Einstellungen, Ausblenden doppelt, unbekannte Größen gelten, und in den Tabellen der App fehlt die neue Spalte. `v5_home_layout.sql` erkannte eine Migration ohne die Prüfung auf ein Objekt.

### Offene Punkte

- **Der Emulator-Ablauf ist wackliger geworden** (siehe oben). Scheitert er wieder, zeigen die neuen Belege in `android-fehler.txt`, ob die App hängt oder der Tipp ins Leere geht.
- **Schrift und Stichwörter des Titels** wie in Teil 1 (Abschnitt 27).
- **Quests ohne Termin** erscheinen weiterhin nicht auf Home.
- **Ziehen mit der Maus** gibt es im Raster nicht; verschoben wird mit „Nach vorn“ und „Nach hinten“.

### Bewusste Grenzen von Teil 2

- Kein Anheften und keine Reihenfolge, die sich selbst anpasst; keine Systemhinweise.
- Schritte der Hauptquest lassen sich auf Home nicht abhaken, und Nebenquests sind Zeilen, keine eigenen Karten je Lens.
- Anpassen nur auf dem Desktop.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 29. Roadmap-Schritt 8, Teil 1: Progress

Begonnen am 24. Dezember 2026. Hasan hat die vier Wochen eigener Nutzung nach Schritt 7 übersprungen; entschieden ist nach seiner Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0029, E26). Die wichtigsten Punkte:

- Version 1 kommt als Schritt 8 in fünf Teilen; Progress zuerst, weil es nur vorhandene Daten zeigt.
- Nichts wird gespeichert: Stufen, Klasse, Titel und Erfolge entstehen aus Ereignissen, Sätzen und Quellen.
- Der Verlauf vergleicht die letzten sechs Wochen mit den sechs davor erst, wenn das Konto alle zwölf Wochen abdeckt.
- Home und Progress lesen die Ereignisse über einen gemeinsamen Provider.

Pull Request #13 bringt Teil 1. Im ersten Lauf der CI (51675338209) waren alle sechs Jobs grün.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| App | Tab „Progress“ auf dem Smartphone und in der Seitenleiste; Statusfenster mit Name, Klasse, Titel, Gesamtstufe und Radar (jetzt und vor vier Wochen); die fünf Stats mit Stufe und XP dieser Woche, zum Vergleichen antippbar; XP pro Woche über zwölf Wochen mit einem Satz zum Vergleich; sechs Erfolge mit Satz beim Antippen; ein Satz zu den Rasttagen. Eine Spalte auf dem Smartphone, ab 880 Punkten Breite zwei |
| Regeln | `apps/app/src/progress/progress.ts`: Stats, Radar, Wochen, Vergleich, zehn Klassen, Titel „Der Beständige“, Erfolge „Zehn Schritte“, „Bestleistung“, „100 Karten“, „Fünf Quellen“, „Der Beständige“ und „Ausgeruht“ |
| Daten | Keine Migration und kein neuer Vertrag. Home und Progress teilen die Ereignisse über `EventDataProvider`; Sätze und Quellen liest Progress nur, solange der Tab vorn ist |
| Tests | Vitest mit 15 Tests; Browser-Test `e2e/progress.mjs` mit zwölf Wochen Vorgeschichte über einen Upload; im Android-Ablauf Progress mit Radar |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify`: 51 Testdateien mit 912 Tests, darunter 140 für die App; 34 Vertragsdateien; OpenAPI gültig; 14 Architekturregeln, 18 Proben | Grün | Grün, 912 Tests |
| Datenbank und Backend | Unverändert; lokal nicht erneut ausgeführt | Grün: V1 bis V5 gegen PostgreSQL 17; Domäne 95, Datenbankzugriff 33 und Spring-Anwendung 239 Testfälle, keiner übersprungen |
| Progress, 5 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API |
| Die zwölf Browser-Tests aus den Schritten 3 bis 7 | Grün gegen die Nachbildung der API; Home liest die Ereignisse jetzt über den gemeinsamen Provider | Grün gegen die echte API; der Browser-Job brauchte 12 Minuten |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: APK 44 MB mit SQLCipher |
| Emulator mit Progress | Nicht ausgeführt | Grün im ersten Lauf: Progress mit Radar auf Android 11, alle Prüfungen in PostgreSQL wie in Abschnitt 28 |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Der neue Browser-Test lief als eigener Schritt |
| iOS | Nicht gebaut | Nicht gebaut |

Der Browser-Test lädt die Vorgeschichte als drittes Gerät hoch: zwei Quests mit Sätzen und Quellen samt Feldstempeln, dazu 94 Ereignisse. Lokal nimmt die Nachbildung das ohne Prüfung an. In der CI nahm die echte API alle Zeilen samt Nutzlasten und Feldstempeln an.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/android/quest-erfassen-und-abhaken.yaml` öffnet nach dem Abschnitt auf Home den Tab „Progress“ und wartet auf das Radar; die übrigen Schritte sind unverändert.
- `.github/workflows/ci.yml` führt `e2e/progress.mjs` nach dem Test des Rasters aus und nimmt sein Protokoll in die Hinweise bei Fehlern auf.
- Home liest die Ereignisse jetzt über den gemeinsamen Provider statt über eine eigene Abfrage. Seine Tests laufen unverändert.

### Aussagekraft

Die Fehler wurden lokal eingebaut, die der App jeweils gegen einen eigenen Bau des Browser-Tests; danach wurde der Code wiederhergestellt.

Alle sieben Fehler in der App hat der Browser-Test `e2e/progress.mjs` erkannt:

| Eingebauter Fehler | Ergebnis |
| --- | --- |
| Progress liest keine Sätze | Erkannt in Schritt 2: „2 von 6“ statt „3 von 6“ Erfolge |
| Das Radar zeigt vor vier Wochen den Stand von heute | Erkannt in Schritt 2 |
| Der Verlauf lässt heute weg | Erkannt in Schritt 5: Die Säule dieser Woche blieb bei 0 |
| Ein zweites Tippen blendet den Satz zum Erfolg nicht aus | Erkannt in Schritt 4 |
| Auch der Desktop zeigt eine Spalte | Erkannt in Schritt 1 |
| Progress rechnet nur beim ersten Öffnen | Erkannt in Schritt 2: „0 von 400 XP“ |
| Antippen eines Stats wählt nichts | Erkannt in Schritt 3 |

Vitest erkannte zwölf weitere: Vergleich ohne zwölf Wochen, Radar ohne Stichtag, Klasse aus den schwächsten Stats, der erste Satz als Bestleistung, Rasttage mit Fortschritt, ein Rasttag heute als eingehalten, Karten mehrfach gezählt, Wiedererkennen als gelernt, „Der Beständige“ ohne Folge, doppelte Ereignisse über Wochen, halb gelesene Quellen und eine Woche ab Sonntag.

### Offene Punkte

- **Intensität:** Bis zum Profil gilt „Dezent“; „Aus“ mit natürlichen Einheiten fehlt.
- **Erfolge aus Zeilen** („Bestleistung“, „Fünf Quellen“) können wieder offen sein, wenn ein Satz oder eine Quelle gelöscht wird.
- **Rechenzeit:** Progress rechnet bei jeder Änderung der Ereignisse alles neu; bei sehr vielen Ereignissen braucht es Zwischenstände.
- **Der Emulator-Ablauf** bleibt zu beobachten (Abschnitt 28).

### Bewusste Grenzen von Teil 1

- Nur ein Titel; Kampagnen, Arcs und Belohnungen kommen mit Explore.
- Kein Datum der Freischaltung und keine Meldung in dem Moment.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 30. Roadmap-Schritt 8, Teil 2: Profil

Begonnen am 25. Dezember 2026, entschieden nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0030, E27). Die wichtigsten Punkte:

- Name, Welt, Intensität und Wochenziel stehen je in einer eigenen Spalte des Profils (Migration V6), nicht in den Einstellungen.
- Die Farben stehen beim Laden fest. Eine Welt gilt im Browser nach dem Neuladen sofort, auf iOS und Android ab dem nächsten Start; jedes Gerät merkt sich die Welt des Profils dafür lokal, bis zum Abmelden.
- „Aus“ blendet XP und Stufen aus und zählt aktive Tage; „Voll“ ist vorerst wie „Dezent“.
- Abmelden zieht von Home ins Profil.
- Offen für Hasan: Das Konzept zeigt XP in Meldungen erst bei „Voll“; ADR 0023 und 0025 legen sie für alle fest. Dieser Teil ändert das nicht.

Pull Request #14 bringt Teil 2.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | Migration V6: `profiles.world`, `profiles.intensity` und `profiles.weekly_target`, jede mit Prüfung der erlaubten Werte |
| Synchronisierung | Die Spalten in den Tabellen der App; die Welt als lokaler Wert `shinka.world`, den das Abmelden mit dem Cache der App entfernt |
| App | Tab „Profile“ mit Name, „seit N Tagen dabei“, Welten Yoru, Asa und Sumi, Intensität Voll, Dezent und Aus, Wochenziel von 1 bis 7 und Konto mit Abmelden; ein Provider an der Wurzel liest die Einstellungen für alle Screens; Home, Progress und die Lenses folgen der Intensität; Home und „Der Beständige“ dem Wochenziel; die Farben der Bewertungen „Schwer“ und „Leicht“ als Tokens je Welt |
| Tests | Vitest für Einstellungen, Namen, Speichern, aktive Tage, Progress bei „Aus“ und das Wochenziel; Kontrast der neuen Tokens; Löschen der Welt beim Abmelden; SQL-Prüfung für V6; Browser-Test `e2e/profile.mjs`; im Android-Ablauf das Profil |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 52 Testdateien mit 925 Tests, davon 150 für die App und 8 für die Tokens, Verträge und Architekturregeln | Grün, dieselben 925 Tests |
| Datenbank: V1 bis V6 in eine leere Datenbank, dann die SQL-Prüfungen samt `v6_profile_preferences.sql` | Grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17.12 |
| Backend | Unverändert; Domäne 95 und Datenbankzugriff 33 Testfälle grün | Grün: Domäne 95, Datenbankzugriff 33 und Spring-Anwendung 239 Testfälle, keiner übersprungen |
| Profil, 6 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API; der Server nimmt die neuen Spalten an |
| Die dreizehn Browser-Tests aus den Schritten 3 bis 8, Teil 1 | Alle grün gegen die Nachbildung der API; der Test der Dev-Lens scheiterte im Gesamtlauf einmal in Schritt 10 (siehe unten) und war einzeln gestartet grün | Alle grün gegen die echte API, in beiden Läufen |
| Android-Bau | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün: APK 44 MB, SQLCipher eingebaut |
| Emulator mit dem Profil | Nicht ausgeführt | Grün im dritten Versuch, vorher zweimal rot (siehe unten) |
| CI-Workflow und Skripte | actionlint ohne Befund | Im Lauf 51686999513 alle sechs Jobs grün, der Emulator-Job im zweiten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

Für die lokalen Browser-Tests lief V6 auch in der Datenbank der Nachbildung. In der CI nahm der echte Server die neuen Spalten an, ohne Änderung am Code der API: Er liest die Spalten aus der Datenbank.

Im Gesamtlauf der lokalen Browser-Tests fand der Test der Dev-Lens in Schritt 10 die Zeile „Heute im Fokus: 1 Min.“ nicht innerhalb von 5 Sekunden. Einzeln gestartet bestand er alle 12 Schritte. Die Zeile liest ihre eigene Abfrage auf `events`; dieser Teil ändert sie nicht. Der Fehler zählt deshalb als Ausreißer unter Last, bleibt aber zu beobachten. In der CI war der Test der Dev-Lens in beiden Läufen grün.

### Der Emulator-Job

| Lauf | Commit | Ergebnis im Emulator | Ursache |
| --- | --- | --- | --- |
| 51684967225 | 61b7f45 | Rot beim Wochenziel im Profil | Der neue Schritt prüfte `profile-target-value`, ohne dorthin zu scrollen; auf dem Smartphone liegt das Wochenziel unterhalb von Welt und Gamification |
| 51686999513 | 92581f2 | Rot bei „Hören“ in der Sprach-Lens | Die Karte wurde um 23:50 UTC mit „Gut“ bewertet. Nach dem Lernschritt von 10 Minuten ist sie erst um 00:00:20 UTC wieder fällig, also am nächsten Tag, und das Tagespensum war damit leer. Der Ablauf hängt hier von der Uhrzeit ab; das Profil hat er bestanden |
| 51686999513, zweiter Versuch | 92581f2 | Grün | Um 23:59 UTC neu gestartet; die Bewertung fiel nach Mitternacht |

Der zweite Fehler hat mit diesem Teil nichts zu tun: Er tritt in jedem Lauf auf, der die Karte in den letzten 10 Minuten vor Mitternacht in der Zeitzone des Emulators bewertet. Mit FSRS selbst nachgerechnet: neue Karte um 23:50:20 UTC mit „Gut“ bewertet, fällig um 00:00:20 UTC.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Die Löschtests in `packages/sync/test` legen zusätzlich die Welt an und prüfen, dass sie nach dem Abmelden fehlt.
- `apps/app/test/home-layout.test.ts` bekommt die neuen Felder des Profils.
- `e2e/android/quest-erfassen-und-abhaken.yaml` öffnet nach Progress das Profil und prüft das Wochenziel.
- `.github/workflows/ci.yml` führt `e2e/profile.mjs` nach Progress aus.

### Aussagekraft

Lokal, einmalig:

- Der Browser-Test erkennt alle acht eingebauten Fehler: Name nur auf dem Gerät gespeichert, Wochenziel ohne Wirkung auf Home, Stufen bei „Aus“, Balance bei „Aus“ in XP, Radar bei „Aus“, Welt im Browser ohne Neuladen, kein Hinweis auf dem anderen Gerät, Welt bleibt nach dem Abmelden im Browser.
- Vitest erkennt 14 weitere: unbekannte Welt gilt, Wochenziel ohne Grenze, Name ohne Kürzen, Einstellungen in `settings` statt in eigenen Spalten, Fokus zählt als aktiver Tag, Tage doppelt gezählt, Woche ohne Ende bei heute, XP-Zeile bei „Aus“, Wochenziel bei „Der Beständige“ übergangen, Text bei „Aus“ mit XP, zu wenig Kontrast in Asa, Welt bleibt nach dem Abmelden im Browser und auf dem Gerät, Spalte fehlt in den Tabellen der App.
- Die SQL-Prüfung erkennt eine V6 ohne Grenze für das Wochenziel.

### Offene Punkte

- **XP in Meldungen bei „Dezent“** (ADR 0030, Punkt 8): Entscheidung von Hasan nötig, weil sie E20 und E22 ändert.
- **Welt auf iOS und Android** erst nach einem Neustart.
- **„Voll“** bekommt Combo-Zähler und Wochen-Arcs erst mit Explore.
- **Uhrzeit im Android-Ablauf:** Der Schritt „Hören“ scheitert, wenn die Bewertung davor in die letzten 10 Minuten vor Mitternacht fällt. Abhilfe wäre, die Zeitzone des Emulators je Lauf so zu wählen, dass er nicht über Mitternacht läuft.

### Bewusste Grenzen von Teil 2

- Export, Konto löschen, Geräte und Stand des Abgleichs kommen in Teil 3; Benachrichtigungen in Teil 6.
- iOS wird weiterhin nicht gebaut.
- Die lokalen Browser-Tests laufen gegen die Nachbildung der API, die in der CI gegen die echte.

## 31. Roadmap-Schritt 8, Teil 3: Konto und Daten

Begonnen am 25. Dezember 2026, entschieden nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0031, E28). Die API kann alles dafür seit Schritt 2 (ADR 0017); dieser Teil bringt es in die App. Die wichtigsten Punkte:

- Das Profil zeigt den Stand des Abgleichs, den Export, die eigenen Geräte und „Konto löschen“.
- Jedes Gerät legt nach der Anmeldung seine Zeile in `devices` an, damit die Liste die Plattform nennt.
- Den Namen der Exportdateien setzt die App, weil der Browser den Namen aus der Antwort der API nicht lesen darf.
- Konto löschen geht in zwei Schritten: erst das Angebot zu sichern, dann die Bestätigung mit „löschen“. Danach löscht die App die lokalen Daten ohne Abmeldung beim Server.

Pull Request #15 bringt Teil 3. Der Server bleibt unverändert.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Synchronisierung | `ApiClient` mit Geräteliste, Entfernen, Export als JSON und CSV und Kontolöschung; `404` beim Löschen heißt gelöscht |
| App | „Daten und Sync“ mit Stand des Abgleichs, wartenden Änderungen und Export; „Geräte“ mit Plattform, „dieses Gerät“, letztem Kontakt, Ablauf und Entfernen mit Rückfrage; „Konto löschen“ in zwei Schritten; die Zeile des Geräts in `devices`; Sichern als Datei im Browser und über das Teilen-Menü |
| Tests | Vitest für die neuen Aufrufe und die Texte; Browser-Test `e2e/account-data.mjs`; im Android-Ablauf der Stand des Abgleichs und „Android · dieses Gerät“, in `run.sh` die Zeile in `devices` beim Server |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 53 Testdateien mit 937 Tests, davon 159 für die App und 56 für `@shinka/sync`, Verträge und Architekturregeln | Grün, dieselben 937 Tests |
| Konto und Daten, 7 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün gegen die echte API und den Test-Anmeldedienst: Export, Entfernen und Kontolöschung wie lokal |
| Die vierzehn Browser-Tests aus den Schritten 3 bis 8, Teil 2 | Alle grün gegen die Nachbildung der API, auch mit dem längeren Warten in `signIn` | Alle grün gegen die echte API |
| Android-Bau und Emulator | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Lauf: Stand des Abgleichs und „Android · dieses Gerät“ im Profil, die Zeile mit `android` in `devices` beim Server |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Im Lauf 51698334281 alle sechs Jobs im ersten Lauf grün; Backend unverändert mit 95, 33 und 239 Testfällen |
| iOS | Nicht gebaut | Nicht gebaut |

Die Nachbildung der API löscht lokal ein Konto wie die echte: alle Zeilen weg, alle Geräte abgemeldet, danach `401` für das alte Zugangstoken. In der CI taten die echte API und der Test-Anmeldedienst dasselbe.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/harness.mjs`: `signIn` wartet nach der Anmeldung zusätzlich, bis nichts mehr auf den Upload wartet (ADR 0031, Punkt 12).
- `e2e/android/quest-erfassen-und-abhaken.yaml` prüft nach dem Wochenziel den Stand des Abgleichs und dieses Gerät in der Liste; `e2e/android/run.sh` die Zeile in `devices`.
- `.github/workflows/ci.yml` führt `e2e/account-data.mjs` nach dem Profil aus.

### Aussagekraft

Lokal, einmalig:

- Der Browser-Test erkennt alle neun eingebauten Fehler: keine Zeile in `devices`, kein Hinweis vor dem Export, Export ohne Netz, CSV ohne Byte-Reihenfolge-Marke, Entfernen ohne Wirkung, Liste lädt beim Zurückkehren nicht neu, Löschen ohne das Angebot zu sichern, Löschen mit einem halben Wort, Löschen ohne Aufräumen der lokalen Daten.
- Vitest erkennt zwölf weitere: `404` beim Löschen als Fehler, gesperrt als gelöscht, falscher Pfad des Exports, Entfernen mit POST, „vor N Minuten“ fehlt, abgemeldete Geräte in der Liste, dieses Gerät nicht zuerst, kein Ablaufdatum, fremde Plattform als Name, falsche Einzahl, Bestätigung ohne das Wort, Dateiname ohne Tag.
- „Dieses Gerät nicht zuerst“ erkannte Vitest zuerst nicht, weil dieses Gerät in den Testdaten auch den jüngsten Kontakt hatte. Jetzt meldet es sich dort früher als das Telefon.
- Nicht prüfbar in dieser Umgebung: Tage in UTC statt in der Zeitzone des Geräts, denn Arbeitsumgebung und CI laufen beide in UTC.

### Offene Punkte

- **Erneute Anmeldung vor dem Löschen** und **Push für ein bald ablaufendes Gerät** bleiben offen wie in ADR 0017.
- **Zwei Browser** heißen in der Liste beide „Browser“; der letzte Kontakt unterscheidet sie.

### Bewusste Grenzen von Teil 3

- Das Teilen-Menü auf iOS und Android prüft kein Test; der Android-Ablauf exportiert nicht.
- iOS wird weiterhin nicht gebaut.

## 32. Roadmap-Schritt 8, Teil 4: Explore

Begonnen am 25. Dezember 2026, entschieden nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0032, E29). Explore liest nur vorhandene Daten und speichert nichts; keine Migration, kein Server. Die wichtigsten Punkte:

- Ein Thema ist eine Quest mit Lens, die auf einen Bereich einzahlt; allgemeine Quests sind Aufgaben und keine Themen.
- Ein Stern leuchtet nach aktiven Tagen, nicht nach XP. So funktioniert die Karte bei jeder Intensität, auch bei „Aus“.
- Linien entstehen nur aus gemeinsamen Tags, nie erfunden.
- Herausforderungen, der Vorschlag auf der Karte, Combo-Zähler und Wochen-Arcs kommen mit den Anpassungsvorschlägen in Teil 5.

Pull Request #16 bringt Teil 4.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| App | Tab „Explore“ zwischen Progress und Profile mit Wissenskarte (Sterne in fünf Sektoren, Siegel der Bereiche, Linien über gemeinsame Tags, Auswahl mit aktiven Tagen, Fokuszeit, Verbindungen, „Als Nächstes“ und „Öffnen“), Lernpfaden, Leseliste und Sammlungen; auf dem Desktop zwei Spalten |
| Gemeinsamer Code | `useRowsWhile` zieht aus Progress in `src/sync/hooks.ts`, weil Explore dieselbe Abfrage braucht, die nur liest, solange der Screen vorn ist |
| Profil | Der Text zu „Voll“ sagt, dass Combo-Zähler und Wochen-Arcs mit den Herausforderungen kommen |
| Tests | Vitest für Themen, Zuordnung der Ereignisse, Karte, Linien, Lernpfade, Leseliste, Sammlungen und Texte; Browser-Test `e2e/explore.mjs` mit Daten eines dritten Geräts aus `e2e/explore-seed.mjs`; im Android-Ablauf Explore mit „Kniebeugen“ |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 54 Testdateien mit 946 Tests, davon 168 für die App, Verträge und Architekturregeln | Grün, dieselben 946 Tests |
| Explore, 6 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Im ersten Lauf rot, im zweiten grün gegen die echte API (siehe unten) |
| Die fünfzehn Browser-Tests aus den Schritten 3 bis 8, Teil 3 | Alle grün gegen die Nachbildung der API | Alle grün gegen die echte API, in beiden Läufen |
| Android-Bau und Emulator | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Lauf mit Explore und „Kniebeugen“; im zweiten Lauf erst im zweiten Versuch (siehe unten) |
| CI-Workflow und Skripte | actionlint ohne Befund | Im Lauf 51711158990 alle sechs Jobs grün, der Emulator-Job im zweiten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

### Was beim Bauen auffiel

- Die erste Fassung wählte ohne Antippen den ersten Stern der Karte statt des aktivsten Themas, denn die Karte ordnet nach Sektoren. Der Browser-Test fand das.
- Welche Schreibweise eines Tags in einer Linie steht, hing von der Reihenfolge der Zeilen in der Datenbank ab. Jetzt liest Explore Quests, Erkenntnisse und Einträge nach ID, also nach Anlegen; auf jedem Gerät gilt dieselbe erste Schreibweise.
- Nach „am 24.12.“ stand ein doppelter Punkt. Der Punkt des Datums schließt jetzt den Satz; Vitest prüft beides.

### Die Läufe in der CI

| Lauf | Commit | Ergebnis | Ursache |
| --- | --- | --- | --- |
| 51708175286 | c5bae23 | Explore rot, alles andere grün, auch der Emulator mit Explore | Die echte API lehnte einen Satz aus den Testdaten ab: Ihm fehlte der fachliche Schlüssel `fitness.set_logged:{itemId}`. Die Nachbildung prüfte den Schlüssel nicht; jetzt tut sie es wie die API |
| 51711158990 | 1633cad | Alle sechzehn Browser-Tests grün, der Emulator rot | Der bekannte Wackler bei `dev-bug-0` (Abschnitt 28); dieselbe App lief im ersten Lauf durch |
| 51711158990, zweiter Versuch | 1633cad | Grün | Nur der Emulator-Job neu gestartet |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/android/quest-erfassen-und-abhaken.yaml` öffnet nach dem Profil Explore und prüft „Kniebeugen“ mit einem aktiven Tag.
- `.github/workflows/ci.yml` führt `e2e/explore.mjs` nach Konto und Daten aus.

### Aussagekraft

Lokal, einmalig:

- Der Browser-Test erkennt alle acht eingebauten Fehler: kein Tab, allgemeine Quest als Stern, Karten ohne Sprache, Auswahl nach Sektor statt nach Aktivität, Tags der Sprache fehlen, „Als Nächstes“ zeigt einen erledigten Schritt, Sammlung öffnet nichts, „Öffnen“ ohne Wirkung.
- Vitest erkennt vierzehn weitere: Fokus ohne Thema, Karten ohne Sprache, allgemeine Quest als Thema, doppelte Fokuszeit, Tags mit Schreibweise, keine Obergrenze, gleiche Plätze, erledigte Pfade, unsortierte Pfade, „liest du“ fehlt, gelesene vorn, Sammlung ab einem Eintrag, doppelter Punkt, erledigter Schritt als nächster.
- Dafür bekam der Test eine erledigte Dev-Quest mit Schritten; ohne sie wäre „erledigte Pfade“ unbemerkt geblieben.

### Offene Punkte

- **Herausforderungen und Vorschläge** auf der Karte kommen mit Teil 5.
- **Viele Ereignisse:** Explore rechnet bei jedem Öffnen aus allen lokalen Ereignissen, wie Progress.

### Bewusste Grenzen von Teil 4

- Die Karte zeigt höchstens 24 Sterne; weitere Themen nennt sie als Zahl.
- Die Beschriftungen naher Sterne können sich überdecken.
- iOS wird weiterhin nicht gebaut.

## 33. Roadmap-Schritt 8, Teil 5: Anpassungen

Begonnen am 25. Dezember 2026, entschieden nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0033, E30). Die wichtigsten Punkte:

- Zwei Regeln lesen vorhandene Daten: eine Quest, die man in mindestens drei der letzten vier Wochen neu angelegt hat, und eine Sprache, deren Tagesziel trotz Übung kaum erreicht wird. Die übrigen Signale aus dem Konzept brauchen eine lokale Aufzeichnung der Nutzung, die es noch nicht gibt.
- Die Regeln laufen lokal nach dem ersten Abgleich: beim Start der App, an jedem neuen Tag und nach einem Wechsel der Einstellung, erst ab 14 Tagen Daten und nie bei „Aus“.
- „Nur vorschlagen“ ist der Standard. Bei „Automatisch mit Hinweis“ greift eine Anpassung sofort; der Hinweis ist die Markierung am Element und der Eintrag im Log.
- Version 1 hat jetzt sieben Teile: Herausforderungen mit Combo-Zähler und Wochen-Arcs folgen in Teil 6, Widgets, Live Activities und Benachrichtigungen in Teil 7.

Pull Request #17 bringt Teil 5.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | Migration V7: Tabelle `adaptations` mit Regel, Ziel, Status, Titel, Grund, Datenbasis, Änderung, angeheftet und entschieden am, Löschvermerken wie alle Tabellen (ADR 0015); Spalte `profiles.adaptation_mode` mit `suggest`, `hint` und `off` |
| Synchronisierung | `adaptations` im lokalen Schema, im Sync Stream und in der Publikation von PowerSync samt Leserecht; die Sync-Regel `fields-lww` stand seit Schritt 1 fest, der Server lernt die Spalten aus der Datenbank |
| App | `src/adapt`: Regeln, Leitplanken und Zusammenfassen gleicher Einträge (`adapt.ts`), Lesen, Anlegen und Entscheiden (`store.ts`), der Durchlauf im Hintergrund der Tabs (`runner.tsx`), Log und Markierung (`parts.tsx`); im Profil „Anpassung durch die App“ und das Anpassungs-Log; „Warum sehe ich das?“ in den Details einer Quest beim Termin und in der Sprach-Lens |
| Tests | Vitest für beide Regeln, Leitplanken, Log und Wirkung (`adapt.test.ts`, 22 Tests) und für Durchlauf und Entscheidungen gegen eine Datenbank im Speicher, die jede Spalte gegen das lokale Schema prüft (`adapt-store.test.ts`, 11 Tests); SQL-Prüfung `v7_adaptations.sql`; Browser-Test `e2e/adaptations.mjs` mit Daten aus `e2e/adaptations-seed.mjs`; im Android-Ablauf „Automatisch mit Hinweis“ im Profil, in `run.sh` die Spalte beim Server |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 56 Testdateien mit 979 Tests, davon 201 für die App, Verträge und Architekturregeln | Grün, dieselben 979 Tests |
| Anpassungen, 8 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün im ersten Lauf gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1 |
| Die sechzehn Browser-Tests aus den Schritten 3 bis 8, Teil 4 | Alle grün gegen die Nachbildung der API, mit dem Durchlauf der Regeln in jedem Test | Alle grün gegen die echte API |
| Datenbank | V1 bis V7 und alle neun SQL-Prüfungen grün gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Backend | Domäne 95 und Datenbankzugriff 33 Testfälle grün mit JUnit ohne Maven, darunter die Kontolöschung über alle Tabellen samt `adaptations` | Grün: Domäne 95, Datenbankzugriff 33 und Spring-Anwendung 239 Testfälle, wie vorher |
| Android-Bau und Emulator | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im zweiten Versuch: „Automatisch mit Hinweis“ im Profil und `hint` in `profiles.adaptation_mode` beim Server; im ersten Versuch rot in der Fitness-Lens, lange vor dem neuen Schritt (siehe unten) |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Im Lauf 51721666408 alle sechs Jobs grün, der Emulator-Job im zweiten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

### Was beim Bauen auffiel

- Die erste Fassung las die Sprache einer Karte aus einer Spalte `cards.language_id`, die es lokal nicht gibt; Karten kennen ihre Sprache über den Eintrag. Der Durchlauf scheiterte still, weil er Fehler nicht meldet, damit sie die App nicht stören, und schlug nichts vor. Der Browser-Test fand es. Vitest fand es nicht, weil die Datenbank im Speicher die Spalte ebenfalls hatte. Jetzt liest die App Karten und Einträge getrennt, und die Datenbank im Speicher lehnt jede Spalte ab, die das lokale Schema nicht kennt; mit der alten Abfrage werden 9 der 11 Tests rot.
- Bei „Automatisch mit Hinweis“ rechnen beide Geräte die Regeln und legen je einen Eintrag an. Das Log zeigt sie als einen, und jede Entscheidung gilt für beide; in der Datenbank stehen danach zwei Zeilen mit derselben Entscheidung.
- Hat ein Gerät entschieden, bevor der doppelte Vorschlag des anderen ankam, zeigte die erste Fassung wieder den Vorschlag, weil er neuer war. Jetzt zeigt das Log die jüngste Entscheidung, sonst den neuesten Vorschlag (ADR 0033, Punkt 5).
- Rückgängig darf einen Termin nicht ohne Tag lassen, wenn man ihm inzwischen eine Uhrzeit gegeben hat; die Datenbank verlangt zur Uhrzeit einen Tag (V1). Dann bleibt der Tag, und der Eintrag sagt, dass die eigene Änderung geblieben ist.

### Die Läufe in der CI

| Lauf | Commit | Ergebnis | Ursache |
| --- | --- | --- | --- |
| 51721666408 | e23f327 | Alle siebzehn Browser-Tests, Datenbank, Backend, TypeScript und der Android-Bau grün, der Emulator rot | In der Fitness-Lens fand Maestro „Zurück“ nach dem Wischen nach oben nicht, drei Minuten vor dem Profil. Derselbe Ablauf ist seit Teil 4 unverändert; die Markierung der Anpassungen zeigt ohne Eintrag nichts. Ein Tipp oder Wischen in den Details, der im langsamen Emulator nicht wirkt, wie in Abschnitt 28 |
| 51721666408, zweiter Versuch | e23f327 | Grün | Nur der Emulator-Job neu gestartet |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `db/tests/v1_sync.sql` erwartet 13 statt 12 synchronisierte Tabellen mit Löschvermerken; V7 bringt `adaptations` dazu.
- `AccountData.fillEveryTable` legt eine Zeile in `adaptations` an. Ohne sie schlägt `loeschtAlleDatenDesKontosInJederTabelleUndNichtsVonAnderen` an, weil die Prüfung in jeder Tabelle mit `user_id` Daten verlangt.
- `apps/app/test/profile.test.ts` und `home-layout.test.ts` bauen Profile mit der neuen Einstellung; `profile.test.ts` prüft zusätzlich, dass sie in ihre eigene Spalte geschrieben wird.
- `e2e/explore-seed.mjs` gibt `uuidV7` für die Testdaten der Anpassungen frei.
- `e2e/android/quest-erfassen-und-abhaken.yaml` stellt im Profil „Automatisch mit Hinweis“ ein, `e2e/android/run.sh` prüft die Spalte beim Server.
- `.github/workflows/ci.yml` führt `e2e/adaptations.mjs` nach Explore aus.

### Aussagekraft

Lokal, einmalig:

- Der Browser-Test erkennt alle acht eingebauten Fehler: Regeln laufen nie, Markierung fehlt, Log ohne Zusammenfassen und Ordnen, „Automatisch mit Hinweis“ legt nur Vorschläge an, ein Wechsel der Einstellung startet keinen Durchlauf, Rückgängig überschreibt einen eigenen Termin, Anheften ohne Wirkung, „Aus“ wird übergangen.
- Vitest erkennt 19 von 20 eingebauten Fehlern in Regeln und Wirkung: ohne 14 Tage, zwei Wochen reichen, schon wiederkehrende noch einmal, erledigte als Ziel, immer der Tag des Anlegens, ohne Termin kein Beginn, heute zählt mit, dreimal erreicht reicht, angeheftet egal, nach dem Ablehnen sofort wieder, Rückgängig überschreibt, Uhrzeit verliert ihren Tag, neuester Vorschlag statt Entscheidung, Entscheidung nur für einen Eintrag, „Automatisch mit Hinweis“ ohne Wirkung, „Aus“ läuft trotzdem, alter Wert aus dem Vorschlag statt von direkt davor, Zurücksetzen ohne angeheftete, bleibt angeheftet nach Rückgängig. Nicht erkannt: „mindestens eine Karte“ entfernt. Der Fehler ändert nichts, weil die Regel erst ab zwei Karten am Tag gilt und zwei Drittel davon gerundet immer mindestens eins sind.
- Die SQL-Prüfungen erkennen alle sieben eingebauten Fehler in V7: Einstellung, Status, Regel und Grund ohne Prüfung, Datenbasis als Liste, kein Löschvermerk, Wiederanlegen nach dem Löschen.

### Offene Punkte

- **Weitere Signale** wie Ansichtswahl, Fokuszeiten, Verschiebungen und Funktionsnutzung brauchen eine lokale Aufzeichnung, verdichtet zu Wochenwerten (Konzept, „Datenschutz“).
- **Doppelte Zeilen** zweier Geräte bleiben in der Tabelle; das Log zeigt sie als eine.
- **XP in Meldungen bei „Dezent“** bleibt für Hasan offen (ADR 0030, Punkt 8).

### Bewusste Grenzen von Teil 5

- Zwei Regeln; eine neue Regel braucht ein Update der App.
- Ein Muster, das im Lauf des Tages entsteht, erscheint erst beim nächsten Start, am nächsten Tag oder nach einem Wechsel der Einstellung.
- Die Zielerreichung zählt die sieben Tage bis gestern; heute ist noch nicht vorbei.
- iOS wird weiterhin nicht gebaut.

## 34. Roadmap-Schritt 8, Teil 6: Herausforderungen und Combo-Zähler

Begonnen am 25. Dezember 2026, entschieden nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0034, E31). Die wichtigsten Punkte:

- Explore zeigt bis zu drei Herausforderungen am Tag, je Bereich höchstens eine, nach vier Vorlagen aus eigenen Daten. Welche Bereiche gelten, ergibt eine feste Reihenfolge je Tag; alle Geräte zeigen dieselben, ohne dass Vorschläge gespeichert werden.
- „Als Quest annehmen“ legt eine allgemeine Quest für heute an, „Nicht interessiert“ blendet aus; beides lässt sich am selben Tag zurücknehmen. Gespeichert werden nur diese Entscheidungen, in der Tabelle `adaptations` aus Teil 5 mit Regeln, die mit `challenge.` beginnen; keine Migration.
- Bei „Voll“ zählt die Sprach-Lens richtige Antworten in Folge.
- Wochen-Arcs folgen mit den Kampagnen nach Version 1: Das Konzept leitet sie aus Kampagnen ab, und für Kampagnen hat die App noch keine Ansicht. Der Vorschlag auf der Karte entfällt, weil er Wissen über Themen braucht, das die App nicht hat.

Pull Request #18 bringt Teil 6.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| App | `src/explore/challenges.ts` mit Vorlagen, Auswahl je Tag und Leitplanken, `challenge-store.ts` mit Annehmen, Ablehnen und Rückgängig, `challenge-parts.tsx` mit „Neue Herausforderungen“ unter den Lernpfaden; Combo-Zähler in der Sprach-Lens; Anpassungs-Log und „Warum sehe ich das?“ lassen Herausforderungen aus; der Text zu „Voll“ im Profil |
| Tests | Vitest für Vorlagen, Auswahl, Leitplanken, Entscheidungen und Combo (`challenges.test.ts`, 16 Tests, mit einer Datenbank im Speicher, die jede Spalte gegen das lokale Schema prüft); Browser-Test `e2e/challenges.mjs` mit Daten aus `e2e/challenges-seed.mjs`; im Android-Ablauf der Abschnitt in Explore |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 57 Testdateien mit 995 Tests, davon 217 für die App, Verträge und Architekturregeln | Grün, dieselben 995 Tests |
| Herausforderungen und Combo-Zähler, 7 Schritte und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün im ersten Lauf gegen die echte API |
| Die siebzehn Browser-Tests aus den Schritten 3 bis 8, Teil 5 | Alle grün gegen die Nachbildung der API | Alle grün gegen die echte API |
| Datenbank und Backend | Unverändert, keine Migration | Grün: alle SQL-Prüfungen, Domäne 95, Datenbankzugriff 33 und Spring-Anwendung 239 Testfälle |
| Android-Bau und Emulator | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im zweiten Versuch mit dem Abschnitt der Herausforderungen in Explore; im ersten Versuch der bekannte Wackler bei `dev-bug-0` (Abschnitt 28), lange vor Explore |
| CI-Workflow und Skripte | actionlint ohne Befund | Im Lauf 51734249891 alle sechs Jobs grün, der Emulator-Job im zweiten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

### Was beim Bauen auffiel

- Herausforderungen und Anpassungen teilen sich eine Tabelle. Ohne Filter hätte das Anpassungs-Log eine angenommene Herausforderung als aktive Anpassung gezeigt und „Alle Anpassungen zurücksetzen“ sie erfasst; die Quest hätte zudem die Markierung „Von der App angepasst“ bekommen. Log, Markierung und Zurücksetzen lassen jetzt alle Regeln mit `challenge.` aus; der Browser-Test prüft das Log.
- Eine angenommene Herausforderung muss stehen bleiben, auch wenn ihre Vorlage danach nicht mehr passt, etwa nach der Fokus-Session, zu der sie aufrief. Deshalb zählen Entscheidungen von heute vor der Auswahl; Vitest prüft das.
- Im Lauf aller Browser-Tests scheiterte der neue Test einmal: Er las die Herausforderungen, bevor alle Daten des dritten Geräts angekommen waren. Solange Karten fehlten, galt Japanisch nicht, und die Auswahl wechselte danach. Jetzt wartet er, bis der Stern von Weimar seinen Tag zeigt; die Erkenntnis dazu wird zuletzt hochgeladen. Danach war er viermal in Folge grün.
- Für Rückgängig braucht die App die Quest, die eine Entscheidung angelegt hat. Das Zusammenfassen gleicher Einträge las die gespeicherte Änderung nur in der Form der Anpassungen; jetzt behält jeder Eintrag sie auch unverändert (`details`).

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `apps/app/test/adapt.test.ts` baut Einträge mit dem neuen Feld `details`.
- `e2e/android/quest-erfassen-und-abhaken.yaml` scrollt in Explore zu „Neue Herausforderungen“.
- `.github/workflows/ci.yml` führt `e2e/challenges.mjs` nach den Anpassungen aus.

### Aussagekraft

Lokal, einmalig:

- Der Browser-Test erkennt alle sieben eingebauten Fehler: keine Herausforderungen, Annehmen ohne Quest, Anpassungs-Log zeigt Herausforderungen, Combo-Zähler auch bei „Dezent“, Combo bleibt nach „Nochmal“, „Aus“ zeigt trotzdem Herausforderungen, Rückgängig ohne Wirkung.
- Vitest erkennt alle 16 eingebauten Fehler: Fokus, Satz und Erkenntnis trotz heute, Hören ohne Mindestzahl an Karten und mit zu kurzem Zeitraum, erledigte Themen, mehr als drei, feste Reihenfolge an jedem Tag, keine Pause nach dem Annehmen, kurze Pause nach dem Ablehnen, Entscheidung von heute verschwindet, Rückgängig löscht eine erledigte Quest, Rückgängig nur für einen von zwei Einträgen, angenommene Quest ohne Termin, Combo ohne Rücksetzen, Combo schon ab eins.

### Offene Punkte

- **Wochen-Arcs** kommen mit den Kampagnen nach Version 1 (ADR 0034, Punkt 1).
- **XP in Meldungen bei „Dezent“** bleibt für Hasan offen (ADR 0030, Punkt 8).

### Bewusste Grenzen von Teil 6

- Vier Vorlagen; ein Konto mit nur allgemeinen Quests sieht keine Herausforderungen.
- Der Combo-Zähler lebt nur in der Sitzung der Sprach-Lens; Wechsel der Quest oder des Screens setzt ihn zurück.
- iOS wird weiterhin nicht gebaut.

## 35. Roadmap-Schritt 8, Teil 7: Benachrichtigungen

Begonnen am 25. Dezember 2026, entschieden nach Hasans Anweisung, jeweils die empfohlene Möglichkeit zu nehmen (ADR 0035, E32). Teil 7 kommt in zwei Pull Requests; dieser Abschnitt beschreibt den ersten. Die wichtigsten Punkte:

- Benachrichtigungen plant die App lokal mit `expo-notifications`, auf iOS und Android; Push vom Server braucht Konten bei Apple und Google, die es noch nicht gibt. Im Browser gibt es keine.
- Erinnerungen an Quests mit Uhrzeit, höchstens 50 in den nächsten 14 Tagen; in der Ruhezeit von 22 bis 7 Uhr rücken sie auf 7 Uhr. Das Wochenreview kommt sonntags um 18 Uhr, ohne Zahlen.
- Die Schalter gelten je Gerät. Beim Abmelden verschwinden alle geplanten und angezeigten Benachrichtigungen samt Schaltern (ADR 0012); bis ein Konto wieder angemeldet ist, plant die App nichts.
- Das Widget „Heute“ und der Timer auf dem Sperrbildschirm für Android folgen im zweiten Pull Request. Widgets und Live Activities für iOS warten auf ein Konto bei Apple, weil iOS weder hier noch in der CI gebaut wird.

Pull Request #19 bringt den ersten Teil.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| App | `src/notify/plan.ts` plant Erinnerungen und Wochenreview, `notifier.ts` übergibt sie dem System, im Browser `notifier.web.ts` ohne Wirkung; `scheduler.tsx` plant beim Start, bei Änderungen an Quests mit Uhrzeit oder an den Schaltern und alle 15 Minuten; Antippen öffnet die Quest oder Progress; im Profil „Benachrichtigungen“ mit Schaltern, Ruhezeit, „Warnungen vor Verlust“ ausgegraut und der nächsten Erinnerung, wie das System sie hält |
| Synchronisierung | `STORAGE_KEYS.notifications` für die Schalter; das Löschen beim Abmelden entfernt sie und ruft auf iOS und Android `cancelNotifications` auf |
| Android | `expo-notifications` als Plugin; Kanäle „Erinnerungen an Quests“ und „Wochenreview“ mit Sichtbarkeit „privat“ auf dem gesperrten Bildschirm |
| Tests | Vitest für Planen, Ruhezeit, Grenzen, Kennungen und Texte (`notify.test.ts`, 8 Tests); Browser-Test `e2e/notifications.mjs`; im Android-Ablauf eine Quest für morgen um 9 Uhr und die nächste Erinnerung im Profil, in `run.sh` die geplante Erinnerung vor und keine geplante Benachrichtigung nach dem Abmelden |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 58 Testdateien mit 1003 Tests, davon 225 für die App und 56 für `@shinka/sync`, Verträge und Architekturregeln | Grün, dieselben 1003 Tests |
| Benachrichtigungen im Browser und die Prüfung der Konsolen | Grün gegen die Nachbildung der API | Grün im ersten Lauf gegen die echte API |
| Die achtzehn Browser-Tests aus den Schritten 3 bis 8, Teil 6 | Grün im zweiten Lauf. Im ersten scheiterten die Tests nach dem mit zwei Geräten an der eigenen PowerSync, die neue Sync-Ströme mit 429 ablehnte, weil Browser aus abgebrochenen Läufen noch verbunden waren; nach dem Neustart des Stacks alle grün | Alle grün gegen die echte API |
| Android-Bau und Emulator mit Erinnerung und Löschen beim Abmelden | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Lauf: Bau mit `expo-notifications` (APK 45 MB), das Profil nennt „Nächste Erinnerung: „Erinnerung von Android“, morgen 09:00“, `run.sh` fand vorher 1 geplante Erinnerung und nach dem Abmelden keine geplante Benachrichtigung mehr |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Im Lauf 51745943438 alle sechs Jobs grün im ersten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `packages/sync/test/native-local-data.test.ts` erwartet beim Abmelden zusätzlich das Löschen der Benachrichtigungen und der Schalter, `web-local-data.test.ts` das Löschen der Schalter.
- `e2e/android/quest-erfassen-und-abhaken.yaml` legt am Ende, damit sich davor nichts verschiebt, eine Quest für morgen um 9 Uhr an und prüft im Profil die nächste Erinnerung; `run.sh` prüft die geplante Erinnerung vor und keine geplante Benachrichtigung nach dem Abmelden.
- `.github/workflows/ci.yml` führt `e2e/notifications.mjs` nach den Herausforderungen aus.

### Aussagekraft

Lokal, einmalig:

- Der Browser-Test erkennt den eingebauten Fehler: Zeigt das Profil im Browser die Schalter statt des Hinweises, scheitert Schritt 1.
- Vitest erkennt alle 15 eingebauten Fehler: ohne Ruhezeit, 7 Uhr schon in der Ruhezeit, späte Erinnerung am selben Morgen, vergangene und erledigte Quests, ohne Grenze von 14 Tagen, mehr als 50, Schalter ohne Wirkung, Wochenreview am Samstag, Kennung ohne lesbaren Zeitpunkt, „morgen“ falsch, Wochenreview nicht im Standard; beim Abmelden bleiben Benachrichtigungen, bleiben die Schalter auf iOS und Android und im Browser.

### Offene Punkte

- **Push vom Server, iOS-Widgets und Live Activities** warten auf die Konten bei Apple und Google.
- **XP in Meldungen bei „Dezent“** bleibt für Hasan offen (ADR 0030, Punkt 8).

### Bewusste Grenzen

- Erinnerungen kommen nur auf Geräten mit installierter App; jedes Gerät plant für sich.
- Wird eine Quest auf einem anderen Gerät erledigt, kommt ihre Erinnerung trotzdem, solange die App auf diesem Gerät nicht lief; beim nächsten Start plant sie neu.
- iOS wird weiterhin nicht gebaut; der Code für iOS ist derselbe wie für Android, aber ungeprüft.

## 36. Roadmap-Schritt 8, Teil 7: Widget „Heute“ und Timer auf dem Sperrbildschirm

Begonnen am 25. Dezember 2026 nach ADR 0035, Punkte 8 und 9 (E32); dieser Abschnitt beschreibt den zweiten Pull Request von Teil 7. Die wichtigsten Punkte:

- Das Widget „Heute“ gibt es für Android, gebaut mit `expo-widgets`: Datum, Fortschritt des Tages mit Balken und die Hauptquest, berechnet wie auf Home. Die App schreibt den Stand, wenn sich Quests, das Abhaken von heute oder der Tag ändern; Antippen öffnet die App.
- Der Timer auf dem Sperrbildschirm zeigt eine laufende Pause zwischen Sätzen und eine Fokus-Session als dauerhafte Benachrichtigung mit Restzeit und Ende als Uhrzeit, ohne Titel von Quests oder Übungen. Die Pause zählt in Schritten von 5 Sekunden, die Fokus-Session in Minuten. Antippen öffnet die Quest. Der Schalter dafür steht im Profil und ist an.
- Beim Abmelden zeigt das Widget wieder den Stand ohne Konto, und der Timer verschwindet (ADR 0012); bis ein Konto wieder angemeldet ist, schreibt die App nichts. Laufende Pausen und Fokus-Sessions enden beim Abmelden jetzt ohne Ereignis; vorher liefen sie im Speicher weiter und wären mit dem Timer im nächsten Konto wieder aufgetaucht.
- Vom Plugin von `expo-widgets` nutzt die App nur den Teil für Android. Das ganze Plugin legte auch für iOS ein Widget-Ziel samt App Group an; iOS-Widgets und Live Activities warten auf ein Konto bei Apple.

Pull Request #20 bringt den zweiten Teil.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| App | `src/widget/today.ts` berechnet den Stand aus Quests und dem Abhaken von heute; `today-widget.tsx` ist das Layout mit der Anweisung `widget`; `surface.android.ts` schreibt mit `updateSnapshot`, auf iOS und im Browser `surface.ts` ohne Wirkung; `updater.tsx` schreibt erst, wenn beide Abfragen geantwortet haben, und nur Änderungen. `src/lock/timer.ts` rechnet Text, Anteil, Ende und den nächsten Wechsel; `timer-layout.tsx` ist das Layout der Benachrichtigung; `notification.android.ts` zeigt sie mit `expo-widgets` im leisen Kanal „Timer auf dem Sperrbildschirm“; `updater.tsx` reiht die Durchläufe und fragt beim ersten Timer nach der Erlaubnis. Im Profil der Schalter „Timer auf dem Sperrbildschirm“, nur auf Android. Beim Abmelden beendet `account.tsx` laufende Pause und Fokus-Session (`focusStore.discard`, `restStore.skip`) |
| Synchronisierung | `NativeStorage.clearWidgets` beim Löschen nach dem Abmelden; `cancelNotifications` entfernt auch die Timer |
| Android | `app.config.ts` wendet nur den Android-Teil des Plugins an: Empfänger `HeuteProvider`, `heute_info.xml`, 3 × 2 Zellen, `initialLayout`, damit das Widget schon vor dem ersten Start etwas zeigt; neue Abhängigkeiten `expo-widgets` und `@expo/ui` |
| Tests | Vitest für Stand, Schreiben und Timer (`widget.test.ts`, 9 Tests); `e2e/android/widget-layouts.mjs` zeichnet beide Layouts in der Laufzeit von `expo-widgets`, in der CI im Android-Bau vor dem Bau; im Android-Ablauf der Schalter und am Ende eine Fokus-Session, die weiterläuft; in `run.sh` Empfänger, Stand mit Hauptquest und Timer vor dem Abmelden, danach Stand ohne Konto und kein Timer |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 59 Testdateien mit 1012 Tests, davon 234 für die App und 56 für `@shinka/sync`, Verträge und Architekturregeln | Grün, dieselben 1012 Tests |
| Layouts von Widget und Timer, 5 Schritte | Grün | Grün im Android-Bau, vor dem Bau |
| Die neunzehn Browser-Tests aus den Schritten 3 bis 8, Teil 7 | Grün nach einem Neustart des eigenen Stacks: im Lauf 18 von 19, `home` las die nächsten Termine einmal, bevor der vierte Eintrag stand, und war danach allein zweimal grün. Davor scheiterten Läufe an der eigenen PowerSync, die nach vielen Läufen Sync-Ströme verzögerte und dann mit 429 ablehnte; der Test der Herausforderungen scheiterte dabei an Wartezeiten und war mit demselben Bau danach viermal in Folge grün | Alle grün im ersten Lauf gegen die echte API |
| Android-Bau und Emulator mit Widget und Timer | Nicht ausgeführt: Hier gibt es kein Android SDK. Lokal geprüft: `expo prebuild` erzeugt Empfänger, Widget-Info und den Eintrag im Manifest; die Skripte von `expo-widgets` bauen die Laufzeit und das Verzeichnis der Layouts samt dem Widget „Heute“ | Grün im ersten Lauf. Der Bau mit `expo-widgets` dauert 14,5 statt 10 Minuten, die APK hat 49 statt 45 MB. Im Emulator stand der Schalter im Profil; `run.sh` fand `HeuteProvider` angemeldet, den Stand mit Hauptquest und den Fokus-Timer bei den Benachrichtigungen, nach dem Abmelden den Stand ohne Konto und keinen Timer |
| CI-Workflow und Skripte | actionlint und shellcheck ohne Befund | Im Lauf 51755725717 alle sechs Jobs grün im ersten Versuch |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `apps/app/test/notify.test.ts` erwartet den neuen Schalter `timer` und prüft zusätzlich, dass Schalter aus dem ersten Pull Request weiter gelten und den Timer an lassen; zwei Aufrufe bauen ihre Schalter aus den Standardwerten statt aus festen Objekten.
- `packages/sync/test/native-local-data.test.ts` erwartet beim Abmelden nach den Benachrichtigungen das Zurücksetzen der Widgets.
- `e2e/android/quest-erfassen-und-abhaken.yaml` prüft am Ende den Schalter und startet eine Fokus-Session, die weiterläuft; `run.sh` prüft Widget und Timer vor und nach dem Abmelden.
- Derselbe Ablauf tippt in der Fitness-Lens ein zweites Mal auf „Zurück“, wenn die Details nach 15 Sekunden noch offen sind. Dort blieben sie in drei Läufen offen, während die Dauer des Trainings tickte: für Pull Request #17 und zweimal nach dem Zusammenführen von #19, jeweils im nächsten Versuch grün. Was danach geprüft wird, bleibt gleich: Die Details sind zu, und die Liste zeigt „2 von 3 Sätzen“.
- `.github/workflows/ci.yml` prüft im Android-Bau vor dem Bau die Layouts.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 22 eingebauten Fehler: Hauptquest, Fortschritt, Balken, Datum und Farben der Welt falsch, „Für heute ist alles erledigt.“ fehlt, Schreiben ohne Änderung, Schreiben nach dem Abmelden, kein Schreiben nach der Wiederaufnahme; Pause abgerundet, mit Übung, ohne Ende, zu späte Aktualisierung; Fokus mit Titel, pausiert mit Ende, abgerundet; Schalter ohne Wirkung, ungültige Zone ohne Ersatz, späterer statt früherer Wechsel; Timer standardmäßig aus, alte Schalter ohne Timer; Widget bleibt beim Abmelden.
- Die Prüfung der Layouts erkennt alle 10 eingebauten Fehler: ein Baustein, den Android nicht zeichnet, ein Modifier, den es übergeht, die fehlende Anweisung `widget`, Antippen ohne Ziel, die Hauptquest in einer Zeile, ein Balken ohne Farbe, „Hauptquest“ ohne Konto, ein Timer ohne `collapsed`, eine Schriftfarbe für hell und dunkel, ein Balken ohne Restzeit.

### Offene Punkte

- **Wie das Widget auf einem Homescreen aussieht**, prüft kein automatischer Test: Android hat keinen Befehl, der ein Widget auf den Homescreen des Emulators legt. Geprüft sind der Empfänger, der abgelegte Stand und das Layout in der Laufzeit von `expo-widgets`.
- **iOS-Widgets und Live Activities** warten auf das Konto bei Apple; dann kommt der iOS-Teil des Plugins dazu.
- **Ob ein Tippen auf „Zurück“ in der Fitness-Lens auch auf echten Geräten verloren geht**, ist offen; bisher fiel es nur im Emulator auf.
- **XP in Meldungen bei „Dezent“** bleibt für Hasan offen (ADR 0030, Punkt 8).

### Bewusste Grenzen

- Das Widget ändert sich nur, wenn die App läuft. Startet sie an einem Tag nicht, zeigt es den Stand des letzten Tages samt dessen Datum; Android kennt keine Zeitleiste wie iOS.
- Die Restzeit springt in Schritten und kann hinterherhinken, wenn das Gerät schläft. Das Ende als Uhrzeit stimmt immer, und zu diesem Zeitpunkt entfernt das System den Timer selbst.
- Blendet das Gerät Inhalte auf dem Sperrbildschirm aus, verbirgt Android auch den Text des Timers; Titel enthält er ohnehin nicht.

## 37. Roadmap-Schritt 9, Teil 1: XP in Meldungen

Begonnen am 25. Dezember 2026 nach ADR 0036 (E33). Hasan hat entschieden, dass Meldungen bei „Dezent“ standardmäßig keine XP nennen und ein Schalter sie einblendet. Damit ist der offene Punkt aus ADR 0030, Punkt 8 beantwortet. Die wichtigsten Punkte:

- Nach dem Abhaken lauten die Meldungen bei „Dezent“ „Schritt erledigt.“, „Satz erledigt.“, „Erkenntnis festgehalten.“ und „Erkenntnis gelöscht.“ Die XP zählen weiter und stehen in den Details, auf Home und in Progress.
- Der Schalter „XP in Meldungen“ steht im Profil unter der Intensität, nur bei „Dezent“. „Voll“ nennt XP in Meldungen immer, „Aus“ nie.
- Der Schalter gilt für das Konto, in der eigenen Spalte `profiles.xp_toasts` (Migration V8); `NULL` heißt aus.

Pull Request #21 bringt diesen Teil.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | `V8__xp_toasts.sql`: Spalte `xp_toasts boolean` in `profiles`; SQL-Prüfung `v8_xp_toasts.sql` |
| Synchronisierung | `profiles.xp_toasts` als Wahrheitswert in `SYNCED_TABLES`; Sync Streams, API, Export und Kontolöschung nehmen die Spalte ohne Änderung mit |
| App | `showsXpInMessages` und `xpToastsOf` in `account/profile.ts`, `useShowsXpInMessages` in `account/preferences.tsx`; die Meldungen der Dev-, Fitness- und Wissens-Lens folgen dieser Regel, Hinweise in den Details weiter `useShowsXp`; `XpMessagesSwitch` im Profil; die Beschreibung von „Voll“ nennt XP in jeder Meldung |
| Tests | Vitest für Lesen und Regel samt Standard; im Browser-Test des Profils ein neuer Schritt; `showXpInMessages` in `e2e/harness.mjs` für die Tests der Dev- und Wissens-Lens |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 59 Testdateien mit 1014 Tests, davon 236 für die App und 56 für `@shinka/sync`, Verträge und Architekturregeln | Grün im Lauf 51784555216: 59 Testdateien mit 1014 Tests |
| SQL-Prüfungen V1 bis V8 | Grün | Grün |
| Java: Domäne und Datenbankzugriff | Grün, 95 und 33 Tests, mit V8 | Grün, dazu die Spring-Anwendung mit 239 Tests |
| Browser-Tests Profil, Dev-, Wissens- und Fitness-Lens | Grün gegen die Nachbildung der API | Grün gegen die echte API, die Wissens-Lens erst nach der Korrektur unten |
| Die übrigen fünfzehn Browser-Tests | Grün: alle 19 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus | Grün; der Test der Herausforderungen scheiterte zweimal an derselben Stelle („b zählt die Bewertung“) und lief im erneuten Versuch grün, siehe unten |
| Android-Ablauf mit „Schritt erledigt.“ | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Versuch, in beiden Läufen |
| iOS | Nicht gebaut | Nicht gebaut |

### Was die CI fand

- **Wissens-Lens:** Im ersten Lauf (51779184016) scheiterte der Test zweimal an derselben Stelle: Ohne Netz nannte die Meldung auf A keine XP. Ursache war der Test, nicht die App. Beide Geräte schalteten „XP in Meldungen“ ein; B klickte genau dann, als der Wert von A per Sync ankam, und schaltete ihn damit wieder aus. Weil der Schalter direkt nach dem Klick noch den alten Wert zeigt, hielt die Hilfe ihn für an. Lokal kam der Wert von A schneller an, bevor B das Profil öffnete. Seit Commit aa03363 schaltet nur A ein, B wartet, bis der Wert ankommt; die Hilfe prüft nach einem Klick erst nach einer Pause und klickt erneut, falls er dann aus ist.
- **Herausforderungen:** Der Test scheiterte im ersten Versuch beider Läufe an derselben Stelle: Nach einer Bewertung zählte B sie nicht innerhalb von 5 Sekunden. Der Test und die Sprach-Lens sind in diesem Teil unverändert; im erneuten Versuch lief er grün. Lokal lief er zweimal grün und einmal rot mit einem anderen Fehler, einer anderen Auswahl auf B. Er bleibt beobachtet.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/dev.mjs` und `e2e/knowledge.mjs` schalten nach der Anmeldung „XP in Meldungen“ ein und prüfen „+20 XP Development“, „Schritt erledigt; seine XP gab es schon.“, „+15 XP Knowledge“ und „Erkenntnis gelöscht; ihre XP bleiben.“ wie bisher. Im Test der Wissens-Lens schaltet A, B wartet auf den Wert.
- `e2e/fitness.mjs` erwartet nach einem Satz „Satz erledigt.“ statt „+5 XP Fitness“: Das ist der neue Standard; dass die XP zählen, prüft der Test weiter auf dem anderen Gerät.
- `e2e/android/quest-erfassen-und-abhaken.yaml` erwartet nach dem Schritt „Schritt erledigt.“ statt „+20 XP Development“; `run.sh` prüft das Ereignis in PostgreSQL wie bisher.
- `e2e/profile.mjs` hat einen Schritt mehr; `apps/app/test/profile.test.ts` und `home-layout.test.ts` bekommen den Schalter im Profil.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 5 eingebauten Fehler: „Voll“ ohne XP, „Dezent“ ohne Schalter mit XP, „Aus“ mit Schalter mit XP, ohne Wert eingeschaltet, Spalte fehlt in der Liste für den Sync.
- Die SQL-Prüfung erkennt eine Spalte als Text statt als Wahrheitswert.
- Die Browser-Tests erkennen alle 6 eingebauten Fehler: Schalter fehlt, Schalter auch bei „Voll“, Schalter nur lokal gespeichert, Satz mit XP ohne Schalter, Schritt und Erkenntnis ohne XP trotz Schalter.

### Bewusste Grenzen

- Ältere App-Versionen kennen den Schalter nicht und nennen weiter XP wie vor ADR 0036.

## 38. Roadmap-Schritt 9, Teil 2: Kampagnen und Missionen

Begonnen am 25. Dezember 2026 nach ADR 0037 (E34), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Hasan hat am selben Tag entschieden, nach „XP in Meldungen“ mit den Kampagnen weiterzumachen. Die Kampagnen kommen in vier Teilen; dieser bringt das Gerüst:

- Kampagnen stehen als Karten oben im Tab Quests, in der Reihenfolge des Anlegens, mit Siegel, Titel, Fortschritt und einer Zeile wie „2 Missionen, 11 Quests“; am Ende „Neue Kampagne“.
- Fortschritt: erledigte von allen einmaligen Quests ihrer Missionen; archivierte und wiederkehrende zählen nicht, die Quests einer abgeschlossenen Mission zählen als erledigt.
- Eigene Screens für Kampagne (Titel, Bereich, Missionen, Löschen samt Missionen) und Mission (Titel, Kampagne, Ende, Abschließen, Quests, „Quest hinzufügen“, Löschen).
- Die Mission einer Quest wählt man in der Schnellerfassung und in den Details; über dem Titel stehen Kampagne und Mission.
- Der Server speichert eine Quest oder Mission, deren Mission oder Kampagne es für das Konto nicht (mehr) gibt, ohne diesen Verweis, statt sie abzulehnen. Missionen, die so ihre Kampagne verlieren, stehen unter „Ohne Kampagne“.

Pull Request #22 bringt diesen Teil.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | Keine Migration: `campaigns`, `missions` und `quests.mission_id` gibt es seit V1 |
| Server | `SyncTables.detachableReferencesOf` für `quests.mission_id` und `missions.campaign_id`; `UploadProcessor` leert einen solchen Verweis, wenn `RowStore.exists` sein Ziel für das Konto nicht findet, und vermerkt das im Ergebnis; `JdbcRowStore.exists` sperrt das Ziel mit `FOR KEY SHARE` wie eine Prüfung des Fremdschlüssels |
| App | `src/campaigns/` mit Daten und Abfragen (`data.ts`), Schreiben (`actions.ts`), `useCampaignData`, der Reihe für Quests, dem Sheet „Neue Kampagne“ und den Screens für Kampagne und Mission; Routen `/campaigns/new`, `/campaigns/[id]` (`none` für „Ohne Kampagne“) und `/missions/[id]`; `createQuest` nimmt eine Mission mit; `QuestRow` trägt `mission_id` |
| Tests | Vitest in `test/campaigns.test.ts`, auch die SQL-Abfragen gegen SQLite; JUnit `DetachedReferencesTest` und ein Fall in `PostgresUploadTest`; Browser-Test `e2e/campaigns.mjs`; im Android-Ablauf eine Kampagne mit Mission und Quest, `run.sh` prüft die Zuordnung in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 60 Testdateien mit 1034 Tests, davon 256 für die App, Verträge und Architekturregeln | Grün im Lauf 51791607959: 60 Testdateien mit 1034 Tests |
| SQL-Prüfungen V1 bis V8 | Unverändert grün; dieser Teil hat keine Migration | Grün |
| Java: Domäne und Datenbankzugriff | Grün, 103 und 34 Tests, der Datenbankzugriff gegen PostgreSQL 16 | Grün, 103 und 34 Tests, dazu die Spring-Anwendung mit 239 |
| Browser-Test der Kampagnen | Grün, 9 Schritte, gegen die Nachbildung der API, die die Regel aus ADR 0037, Punkt 11 nachbildet | Grün im ersten Versuch gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1, samt der Quest und der Mission ohne Netz |
| Die übrigen neunzehn Browser-Tests | Grün: alle 20 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus | Grün im ersten Versuch |
| Android-Ablauf mit Kampagne, Mission und Quest | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Versuch; `run.sh` meldet „Halbmarathon laufen“ mit der Mission „Grundlagenausdauer“ und der Quest daraus in PostgreSQL |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Die Vorlagen für `QuestRow` in fünf Vitest-Dateien bekommen `mission_id: null`.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 10 eingebauten Fehler: Abschluss zählt nicht, wiederkehrende Quests zählen, archivierte Missionen erscheinen, Missionen mit gelöschter Kampagne fehlen unter „Ohne Kampagne“, Löschen trifft fremde Missionen, Titel ohne Grenze, Mission fällt beim Erfassen weg, abgeschlossene Mission nicht mehr wählbar, Reihenfolge ohne Ende, leere Mission ohne Satz.
- JUnit erkennt alle 7 eingebauten Fehler: keine Regel, Regel nur für Quests, Regel auch für Schritte, ohne Hinweis im Ergebnis, Prüfung immer erfüllt, Prüfung ohne Konto, ein Wert ohne UUID wird geleert.
- Die Browser-Tests erkennen alle 6 eingebauten Fehler: Karte ohne Fortschritt, Mission nicht vorgewählt, Zuordnung in den Details ohne Wirkung, keine Karte „Ohne Kampagne“, Löschen ohne Missionen, Abschließen ohne Wirkung. Läuft die Nachbildung der API ohne die Regel, scheitert der Test daran, dass die ohne Netz erfasste Quest beim Server fehlt.

### Bewusste Grenzen

- Kampagnen lassen sich nur löschen, nicht archivieren; ein Abschluss kommt mit den Zielen in Teil 3.
- Die Karten zeigen noch keine Bestleistung oder Wortzahl wie im Prototyp, die Fitness-Lens kein Kampagnenziel; das bringt Teil 3.
- Andere Verweise ins Leere lehnt der Server weiter ab, etwa eine Erkenntnis zu einer Quest, die ein anderes Gerät gelöscht hat, oder eine Verknüpfung zu einer entfernten Teilfrage (ADR 0025).

## 39. Roadmap-Schritt 9, Teil 3: Ziele der Kampagnen

Begonnen am 25. Dezember 2026 nach ADR 0038 (E35), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Dieser Teil macht Kampagnen messbar, wie der Prototyp sie zeigt:

- Ein Ziel je Bereich: Fitness mit einer Übung, Start und Ziel in Kilogramm oder Wiederholungen; Sprachen mit einer Sprache und einer Zahl gelernter Wörter; Rituale mit Wochen in Serie. Entwicklung und Wissen behalten den Fortschritt aus den Quests.
- Fortschritt und Zeile der Karte kommen aus den eigenen Daten, etwa „Bestleistung 80 kg“, „2 von 4 Wörtern“ oder „Serie seit 8 Wochen“; bei 100 % steht „Ziel erreicht“ davor.
- Jede Kampagne lässt sich abschließen und wieder öffnen; abgeschlossene stehen hinten und gedämpft.
- Die Fitness-Lens zeigt für eine Übung mit dem Ziel einer aktiven Fitness-Kampagne den Abschnitt „Kampagne: <Titel>“ mit Start, Bestleistung und Ziel.
- Migration V9 legt `campaigns.goal` und `campaigns.status` an.

Pull Request #23 bringt diesen Teil.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | V9: `campaigns.goal` als `jsonb` mit einer Prüfung der Form je Art (Schlüssel, Typen, Grenzen, ganze Zahlen; in `COALESCE`, weil eine Prüfung mit dem Ergebnis `NULL` als erfüllt gälte), `campaigns.status` mit `active` und `done`, Standard `active` |
| Sync und Server | `goal` und `status` in der Tabelle `campaigns` des Clients; Server, Sync Streams und Export bleiben unverändert (ADR 0038, Punkt 8) |
| App | `src/campaigns/goals.ts` mit dem Schema wie in V9, dem Stand je Art, den Zeilen und den Eingaben; `summary.ts` für Karte und Screen und die Zuordnung zur Fitness-Lens; `goal-form.tsx` für den Abschnitt „Ziel“, `fitness-goal.tsx` für den Abschnitt in der Fitness-Lens; `useGoalFacts` liest Sätze, gelernte Wörter und die Serie; der Screen der Kampagne mit Ziel, „Ziel erreicht“, Abschließen und Wieder öffnen; ein Wechsel des Bereichs entfernt das Ziel |
| Tests | Vitest in `test/goals.test.ts`, auch die Abfrage der gelernten Wörter gegen SQLite; SQL-Prüfung `v9_campaign_goals.sql`; Browser-Test `e2e/goals.mjs`; im Android-Ablauf die Kampagne „Rudern 60 kg“ mit Ziel und ihr Abschnitt in der Fitness-Lens, `run.sh` prüft das Ziel in PostgreSQL |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 61 Testdateien mit 1052 Tests, davon 274 für die App, Verträge und Architekturregeln; dazu die bekannte Warnung zu OpenAPI | Grün im Lauf 51801161233: 61 Testdateien mit 1052 Tests |
| SQL-Prüfungen V1 bis V9 | Grün, alle elf gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Java: Domäne und Datenbankzugriff | Grün, 103 und 34 Tests, der Datenbankzugriff mit V9 | Grün, 103 und 34 Tests, dazu die Spring-Anwendung mit 239 |
| Browser-Test der Ziele | Grün, 5 Schritte und die Prüfung der Konsolen, gegen die Nachbildung der API | Grün im ersten Versuch gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1 |
| Die übrigen zwanzig Browser-Tests | Grün: alle 21 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus, darunter der Test der Kampagnen mit dem neuen Abschnitt „Ziel“ im Screen | Grün im ersten Versuch |
| Android-Ablauf mit Kampagnenziel | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im zweiten Versuch; `run.sh` meldet „Rudern 60 kg“ mit dem Ziel 60 kg Rudern ab 40 kg in PostgreSQL, die Fitness-Lens zeigte „Bestleistung 42,5 kg“. Im ersten Versuch blieb die Sprach-Lens nach dem Tippen auf „Zurück“ offen, während das Testwerkzeug im Emulator abstürzte, lange vor den Kampagnen |
| iOS | Nicht gebaut | Nicht gebaut |

### Was die CI fand

- Im ersten Lauf von Pull Request #23 scheiterte der Android-Ablauf in der Sprach-Lens: Das Tippen auf „Zurück“ schloss die Details nicht, und im Protokoll des Systems stürzte gleichzeitig die Instrumentierung von Maestro ab. Dieselbe Stelle blieb schon in den Abschnitten 25 und 26 hängen; der Schritt liegt vor allem, was dieser Teil ändert. Die Wiederholung des Jobs war grün.

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Im Screen einer Fitness-Kampagne steht jetzt das Ziel über den Missionen. Der Android-Ablauf aus Teil 2 scrollt deshalb zur Eingabe der Mission und danach zurück zu „Zurück“, statt beides ohne Scrollen zu erwarten; geprüft wird dasselbe.
- Der Schritt „Fehler als Hinweise zeigen“ in der CI liest jetzt auch die Konsolen der Tests für Kampagnen und Ziele; die der Kampagnen fehlte dort seit Teil 2.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 11 eingebauten Fehler: Ziel unter dem Start gilt als gültig, Anteil ohne Start, Ziel gilt in jedem Bereich, Wörter mit zwei Karten doppelt gezählt, Wörter ohne Bewertung gezählt, Karte ohne „Ziel erreicht“, abgeschlossene Kampagnen vorn, Wechsel des Bereichs behält das Ziel, Fitness-Lens mit abgeschlossenen Kampagnen, Komma nicht gelesen, Eingabe mit Ziel gleich Start. Den letzten Fehler erkannte Vitest erst nach einem zusätzlichen Fall; vorher prüfte der Test nur ein Ziel unter dem Start.
- Die SQL-Prüfung erkennt alle 6 eingebauten Fehler in V9: ohne `COALESCE`, Ziel gleich Start, Status `archived`, Sprache ohne UUID, fremde Schlüssel, Wiederholungen mit Komma.
- Der Browser-Test erkennt alle 5 eingebauten Fehler: Fitness-Lens mit abgeschlossenen Kampagnen, Wechsel des Bereichs behält das Ziel beim Server, Wörter ohne Bewertung gezählt, abgeschlossene Kampagnen vorn, Ziel unter dem Start gespeichert.

### Bewusste Grenzen

- Gelernt heißt: Eine Karte des Eintrags wurde mindestens einmal bewertet. Ein Wort, das man danach wieder vergisst, zählt weiter.
- Die Bestleistung zählt eine Übung nach ihrem Namen wie „Letztes Mal“; „Bankdrücken“ und „Bankdrücken Kurzhantel“ sind zwei Übungen.
- Setzen zwei Geräte zugleich ein Ziel, gewinnt eines als Ganzes nach dem Feldstempel (E9); Übung, Start und Ziel mischen sich nicht.
- Meilensteine einer Sprache aus ihrem Ziel und Belohnungen kommen später, Wochen-Arcs in Teil 4.

## 40. Roadmap-Schritt 9, Teil 4: Wochen-Arcs

Begonnen am 25. Dezember 2026 nach ADR 0039 (E36), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Das Konzept verspricht neben den täglichen Herausforderungen einen wöchentlichen Arc aus den Kampagnen, sichtbar bei „Voll“:

- Je Woche ein Arc, Montag bis Sonntag wie der Wochenrhythmus. Die Kampagne wechselt reihum unter denen, die vor dem Montag angelegt wurden; ist die an der Reihe abgeschlossen, folgt die nächste aktive. Den Zeitpunkt des Anlegens liest die App aus der UUIDv7 der Kampagne.
- Die Aufgabe folgt dem Ziel: „An 2 Tagen <Übung> trainieren“, „<n> neue Wörter in <Sprache> lernen“ mit n = neue Karten am Tag × 5, „Das Wochenziel von <k> Tagen erreichen“ oder ohne messbares Ziel „3 Quests aus „<Titel>“ erledigen“.
- Explore zeigt über den Herausforderungen den Abschnitt „Arc der Woche“ mit Stand, Balken und den Tagen bis Sonntag, der Screen der Kampagne dieselbe Aufgabe. Ohne Arc sagt der Abschnitt, wann der erste kommt.
- Nichts wird gespeichert, es gibt keine XP und keine Migration.

Pull Request #24 bringt diesen Teil.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| App | `src/campaigns/arcs.ts` mit Woche, Wahl der Kampagne, Aufgabe und Stand je Art und den Texten; `useWeeklyArc` in `hooks.ts` liest nur bei „Voll“ und, in Explore, nur solange der Tab vorn ist; `src/explore/arc-parts.tsx` mit dem Abschnitt „Arc der Woche“; im Screen der Kampagne die Zeile `campaign-arc`; im Profil nennt die Beschreibung von „Voll“ den Arc |
| Datenbank, Server, Sync | Unverändert |
| Tests | Vitest in `test/arcs.test.ts`, auch die Abfrage der ersten Bewertungen gegen SQLite; Browser-Test `e2e/arcs.mjs`; im Android-Ablauf der Abschnitt bei „Voll“ in Explore |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 62 Testdateien mit 1069 Tests, davon 291 für die App, Verträge und Architekturregeln; dazu die bekannte Warnung zu OpenAPI | Grün im Lauf 51808586615: 62 Testdateien mit 1069 Tests |
| SQL-Prüfungen V1 bis V9 | Unverändert; dieser Teil hat keine Migration | Grün gegen PostgreSQL 17 |
| Java: Domäne und Datenbankzugriff | Unverändert | Grün, 103 und 34 Tests, dazu die Spring-Anwendung mit 239 |
| Browser-Test der Arcs | Grün, 6 Schritte und die Prüfung der Konsolen, gegen die Nachbildung der API | Grün im ersten Versuch gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1; die API nimmt Kampagnen mit einer UUIDv7 aus der Vorwoche an |
| Die übrigen einundzwanzig Browser-Tests | Grün: alle 22 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus | Grün im ersten Versuch |
| Android-Ablauf mit dem Abschnitt „Arc der Woche“ | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Versuch; bei „Voll“ nannte Explore ohne Kampagne, wann der erste Arc kommt, danach lief der Ablauf bei „Dezent“ weiter |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Der Android-Ablauf stellt vor Explore „Voll“ ein und danach wieder „Dezent“, damit die Meldungen bleiben, wie die späteren Schritte sie erwarten.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 15 eingebauten Fehler: Abgeschlossene bleiben an der Reihe, neue Kampagnen sofort an der Reihe, Zeit ohne UUIDv7, Sätze jeder Übung zählen, Sätze statt Tage, Wörter ohne Grenze der Woche, Wörter für sieben statt fünf Tage, Quests fremder Missionen zählen, wiederkehrende Quests nur einmal, Woche ab Sonntag, Tage ohne heute, letzte statt erste Bewertung, „Geschafft“ erst über dem Ziel, Reihenfolge nach dem Text statt der Zeit, keine Rotation je Woche. Den vorletzten erkannte Vitest erst, nachdem der Test Zeitpunkte nahm, deren Reihenfolge als Text eine andere ist.
- Der Browser-Test erkennt alle 5 eingebauten Fehler: Arc bei jeder Stufe, abgeschlossene Kampagne bleibt an der Reihe, Zeit ohne UUIDv7, Tippen auf den Arc ohne Wirkung, Arc im Screen jeder Kampagne. Den letzten erkannte er erst mit einem zusätzlichen Blick in den Screen einer Kampagne, die den Arc nicht trägt.

### Bewusste Grenzen

- Der Arc lässt sich nicht tauschen oder überspringen; wer ihn nicht will, wählt „Dezent“.
- Ein Arc bringt keine XP und keine Belohnung; Belohnungen kommen in Teil 5.
- Wird eine Kampagne gelöscht, rücken die übrigen in der Reihe nach, und der Arc der laufenden Woche kann wechseln.

## 41. Roadmap-Schritt 9, Teil 5: Belohnungen aus Kampagnen

Begonnen am 25. Dezember 2026 nach ADR 0040 (E37), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Das Konzept nennt als kosmetische Belohnungen von Kampagnen ein Emblem, ein Lichtmotiv für das Theme und einen Titel:

- Jede abgeschlossene Kampagne ergibt ein Emblem; Progress zeigt sie unter den Erfolgen.
- Die erste abgeschlossene Kampagne eines Bereichs schaltet seinen Titel frei („Der Baumeister“, „Der Unermüdliche“, „Der Vielsprachige“, „Der Gelehrte“, „Der Gefestigte“) und sein Licht, einen weichen Schein oben auf Home.
- Im Profil wählt man unter „Belohnungen“ Titel („Automatisch“ oder ein freigeschalteter) und Lichtmotiv („Keins“ oder ein freigeschaltetes). Gespeichert wird nur die Wahl, in `profiles.title_key` und `profiles.light_key` (V10); was freigeschaltet ist, rechnet die App aus dem Status der Kampagnen. Ist eine gewählte Belohnung nicht mehr freigeschaltet, gilt der Standard.

Pull Request #25 bringt diesen Teil. Damit ist Schritt 9 abgeschlossen.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | V10: `profiles.title_key` mit `steady` und den fünf Bereichen, `profiles.light_key` mit den fünf Bereichen, je mit Prüfung; NULL heißt der Standard |
| Sync und Server | Die zwei Spalten in der Tabelle `profiles` des Clients; Server, Sync Streams und Export bleiben unverändert |
| Sprach-Lens | `useLanguageData` meldet „geladen“ erst mit Karten und Bewertungen (siehe „Was die CI fand“) |
| App | `src/campaigns/rewards.ts` mit Emblemen, freigeschalteten Titeln und Lichtern und der Wahl mit Rückfall auf den Standard; `steadyUnlocked` in `progress.ts` mit der Regel des Erfolgs „Der Beständige“; in Progress der Abschnitt „Embleme“ und der gewählte Titel im Statusfenster; im Profil der Abschnitt „Belohnungen“ (`src/profile/rewards-parts.tsx`); auf Home das Lichtmotiv (`src/home/light-motif.tsx`) |
| Tests | Vitest in `test/rewards.test.ts`; SQL-Prüfung `v10_rewards.sql`; Browser-Test `e2e/rewards.mjs`; im Android-Ablauf die Embleme in Progress; der Android-Ablauf geteilt in `quest-erfassen-und-abhaken.yaml` und `sprache-wissen-kampagnen.yaml` |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 63 Testdateien mit 1076 Tests, davon 298 für die App, Verträge und Architekturregeln; dazu die bekannte Warnung zu OpenAPI | Grün im Lauf 51818283430: 63 Testdateien mit 1076 Tests |
| SQL-Prüfungen V1 bis V10 | Grün, alle zwölf gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Java: Domäne und Datenbankzugriff | Grün, 103 und 34 Tests, der Datenbankzugriff mit V10 | Grün, 103 und 34 Tests, dazu die Spring-Anwendung mit 239 |
| Browser-Test der Belohnungen | Grün, 5 Schritte und die Prüfung der Konsolen, gegen die Nachbildung der API | Grün im ersten Versuch gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1 |
| Die übrigen zweiundzwanzig Browser-Tests | Grün: alle 23 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus, mit der geänderten Sprach-Lens | Grün im ersten Versuch, darunter der Test der Herausforderungen |
| Android-Ablauf mit den Emblemen in Progress | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Versuch; die zwei Teile des Ablaufs dauerten 5 Minuten 5 Sekunden und 4 Minuten 20 Sekunden |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Die Vorlagen für `Profile` in `test/profile.test.ts` und `test/home-layout.test.ts` bekommen `titleKey` und `lightKey`.
- Der Android-Ablauf nach der Anmeldung steht in zwei Dateien statt einer (siehe „Was die CI fand“); die Schritte und Prüfungen sind dieselben.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 9 eingebauten Fehler: Embleme auch aktiver Kampagnen, Embleme ohne Reihenfolge des Anlegens, Bereiche aus allen Kampagnen, „Der Beständige“ hinter den Titeln der Bereiche, Titel ohne Freischaltung, Licht ohne Freischaltung, kleingeschriebene Schlüssel, „Der Beständige“ schon nach sieben Wochen, ein Titel als Licht.
- Die SQL-Prüfung erkennt alle 4 eingebauten Fehler in V10: Titel ohne Prüfung, „steady“ als Licht, kleingeschriebene Bereiche, Licht ohne Prüfung.
- Der Browser-Test erkennt alle 5 eingebauten Fehler: Embleme auch aktiver Kampagnen, Licht ohne Freischaltung, Titel nicht gespeichert, Progress zeigt immer den automatischen Titel, Home zeigt das erste freigeschaltete Licht statt des gewählten.

### Was die CI fand

- Nach dem Zusammenführen von Pull Request #24 scheiterte auf main der Test der Herausforderungen an „b zählt die Bewertung“, wie schon zweimal bei Pull Request #21 (Abschnitt 37). Die Ursache liegt in der App, nicht im Test: Die Sprach-Lens galt als geladen, sobald die Sprache da war, Karten und Bewertungen kamen erst danach. In dieser Zeit zeigte der Ring „0 von 3“, und schon wiederholte Karten galten als neu. Las der Test den Stand in diesem Moment, stimmte die Zählung danach nicht. Jetzt wartet `useLanguageData`, bis auch Karten und Bewertungen geladen sind; der Test bleibt, wie er ist.
- Auf main scheiterte nach #24 auch der Emulator-Job, zweimal an derselben Stelle: Maestro verlor seinen Treiber im Emulator („Device server died“, „device 'emulator-5554' not found“), jeweils gut zehn Minuten nach Beginn des Ablaufs „Quest erfassen und abhaken“ (Verbindung 613 und 616 Sekunden alt). Mit den Schritten aus den Teilen 3 und 4 dauerte der Ablauf erstmals länger als zehn Minuten; für Pull Request #24 lief er noch in 9 Minuten 38 Sekunden durch. Der Ablauf ist jetzt geteilt: `quest-erfassen-und-abhaken.yaml` endet nach der Dev-Lens in der Quest-Liste, `sprache-wissen-kampagnen.yaml` macht dort mit der Sprach-Lens weiter, und `run.sh` ruft beide nacheinander auf.

### Was beim Testen auffiel

- Wählt man im Profil schnell nacheinander Titel und Licht, bleibt der zweite Tipp ohne Wirkung, solange das Speichern des ersten läuft; die Knöpfe sind in der Zeit gesperrt. Der Browser-Test wartet deshalb, bis die erste Wahl angezeigt wird.

### Bewusste Grenzen

- Freischaltungen werden nicht gespeichert: Wer eine Kampagne wieder öffnet oder löscht, verliert ihre Belohnungen, bis sie wieder abgeschlossen ist.
- Die Titel sind wie „Der Beständige“ grammatisch männlich.
- Das Lichtmotiv liegt nur auf Home; andere Screens und die Welten selbst bleiben unverändert.

## 42. Roadmap-Schritt 10: Kaltstart mit Onboarding

Begonnen am 25. Dezember 2026 nach ADR 0041 (E38), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Die Roadmap endete mit Schritt 9; vom Konzept fehlte, was ohne Hasans Konten geht, nur noch der Kaltstart:

- Ein neues Konto sieht oben auf Home die Karte „Willkommen“ mit „In einer Minute einrichten“ und „Später“. Neu ist ein Konto, solange sein Profil keine Antwort zum Kaltstart hat und es keine Quest gibt; das prüft die App erst nach dem ersten Abgleich.
- Das Einrichten fragt in vier Schritten nach Interessen, Wochenrhythmus, Intensität und Welt und schlägt dann je Interesse Starter-Quests vor, jede abwählbar: Push-Pull-Legs, eine Sprache mit 20 neuen Karten am Tag, eine Leseliste, ein eigenes Projekt und Meditation. Sie entstehen aus festen Sätzen über die Typerkennung; eine neue Sprache führt wie in der Schnellerfassung zu ihrem Formular.
- „Fertig“ speichert die Antworten wie das Profil und vermerkt `done`, „Später“ und „Überspringen“ vermerken `later` (V11). Eine andere Welt gilt im Browser sofort.

Pull Request #26 bringt diesen Schritt. Vorher liefen auf main nach dem Zusammenführen von Pull Request #25 alle sechs CI-Jobs im ersten Versuch grün, auch der Emulator-Job mit dem geteilten Android-Ablauf aus Abschnitt 41.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Datenbank | V11: `profiles.onboarding` mit `done` und `later`, mit Prüfung; NULL heißt noch keine Antwort |
| Sync und Server | Die Spalte in der Tabelle `profiles` des Clients; Server, Sync Streams und Export bleiben unverändert |
| App | `src/onboarding/onboarding.ts` mit der Erkennung eines neuen Kontos, den Vorschlägen und ihrem Weg durch die Typerkennung; `welcome-card.tsx` auf Home; `onboarding-screen.tsx` und die Route `/onboarding`; die Auswahl von Welt, Intensität und Wochenziel aus dem Profil, mit eigenen Kennungen (`idPrefix`); `applyWorld` lädt im Browser auf Wunsch eine bestimmte Seite |
| CI | Die Zeitgrenze des Browser-Jobs steigt von 25 auf 30 Minuten; für Pull Request #25 brauchte er mit 23 Tests schon 18 Minuten |
| Tests | Vitest in `test/onboarding.test.ts`; SQL-Prüfung `v11_onboarding.sql`; Browser-Test `e2e/onboarding.mjs`; im Android-Ablauf keine Karte für ein Konto mit Quests |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 64 Testdateien mit 1083 Tests, davon 305 für die App, Verträge und Architekturregeln; dazu die bekannte Warnung zu OpenAPI | Grün im Lauf 51825664440: 64 Testdateien mit 1083 Tests |
| SQL-Prüfungen V1 bis V11 | Grün, alle dreizehn gegen PostgreSQL 16 | Grün gegen PostgreSQL 17 |
| Java: Domäne und Datenbankzugriff | Grün, 103 und 34 Tests, der Datenbankzugriff mit V11 | Grün, 103 und 34 Tests, dazu die Spring-Anwendung mit 239 |
| Browser-Test des Kaltstarts | Grün, 5 Schritte und die Prüfung der Konsolen, gegen die Nachbildung der API | Grün im ersten Versuch gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1 |
| Die übrigen dreiundzwanzig Browser-Tests | Grün: alle 24 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus | Grün im ersten Versuch; der Browser-Job brauchte 17 Minuten 20 Sekunden |
| Android-Ablauf ohne Karte | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im zweiten Versuch; im ersten stürzte die Instrumentierung von Maestro beim Anlegen eines Bugs in der Dev-Lens ab (`dev-bug-0`, wie in den Abschnitten 32 und 34), lange nach der Prüfung auf Home. Die zwei Teile des Ablaufs dauerten 5 Minuten 57 Sekunden und 4 Minuten 30 Sekunden |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- Die Vorlagen für `Profile` in `test/profile.test.ts` und `test/home-layout.test.ts` bekommen `onboarding`.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 7 eingebauten Fehler: Karte vor dem ersten Abgleich, Karte trotz Quests, ein Vorschlag für Sprachen ohne Namen, die Sprache als gewöhnliche Quest, eine vorhandene Sprache führt trotzdem zum Formular, falscher Tag für „Pull“, ein Name ohne Putzen.
- Die SQL-Prüfung erkennt beide eingebauten Fehler in V11: ohne Prüfung, mit „skipped“.
- Der Browser-Test erkennt alle 5 eingebauten Fehler: Karte trotz Antwort, Karte trotz Quests, Intensität nicht gespeichert, Abwahl eines Vorschlags ohne Wirkung, die Welt gilt im Browser erst beim nächsten Start.

### Bewusste Grenzen

- Die Interessen werden nicht gespeichert; sie wählen nur die Vorschläge. Explore und die Herausforderungen kennen sie deshalb nicht.
- Wer „Später“ gewählt hat, findet das Einrichten nicht wieder; alles darin geht auch im Profil und mit der Schnellerfassung.
- Auf iOS und Android gilt eine im Kaltstart gewählte Welt wie im Profil erst ab dem nächsten Start der App.

## 43. Roadmap-Schritt 11: Barrierefreiheit im Browser

Begonnen am 25. Dezember 2026 nach ADR 0042 (E39), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Nach Schritt 10 fehlte vom Konzept, was ohne Hasans Konten und offene Fragen geht, nur die Prüfung der Qualitätsziele. Kontrast von Text und Grund rechnete schon ein Vitest-Test nach; Namen für Screenreader, Rollen und den Kontrast auf den echten Screens prüfte nichts. Eine erste Prüfung mit axe-core fand auf fast jedem Screen Verstöße:

- Knöpfe mit eigenem Namen, der vom sichtbaren Text abweicht (WCAG 2.5.3), etwa die Hauptquest auf Home, die Welten, die Karten des Boards und der Kampagnen, die Erfolge, die Zeilen der Missionen und die Karteikarte, deren Name „Karte umdrehen“ das Wort verbarg.
- Rollen ohne passende Umgebung: Reiter der Seitenleiste ohne Liste, Spalten des Boards als Liste mit Überschrift, `aria-selected` an Knöpfen der Befehlspalette.
- Kontrast: offene Erfolge und abgeschlossene Kampagnen über die Deckkraft abgeschwächt, Text in Bereichsfarbe auf getönter Fläche und in Asa die Bereichsfarben selbst (Fitness 4,28:1 auf Weiß, Wissen 3,47:1).
- Sterne der Wissenskarte mit überlappenden Flächen und Explore ohne Inhalt per Tastatur nicht erreichbar.

Pull Request #27 behebt das und prüft jeden Screen in der CI.

### Umgesetzt

| Bereich | Inhalt |
| --- | --- |
| Test | `e2e/accessibility.mjs` mit axe-core 4.14.1 (MPL-2.0, nur im Test) nach WCAG 2.0, 2.1 und 2.2, Stufe A und AA; Selbstprobe; ein neues Konto mit Kaltstart und ein Konto mit Daten, auf Smartphone und Desktop, in Yoru, Asa und Sumi; jede Verletzung nennt Screen, Regel, Test-ID und Element |
| Namen | Ohne eigenen Namen, der Name kommt aus dem Text: Hauptquest, Nebenquests und Termine auf Home, „Neue Kampagne“, Karten der Kampagnen, Zeilen der Missionen, der Weg zur Mission in den Details, Karten des Boards, Fokus-Start, Stats und Erfolge in Progress, Welten, Lernpfade und Arc in Explore, Karteikarte; „Quest erstellen“ mit Text nur ohne eigenen Namen; „Esc, Befehlspalette schließen“; Siegel, Kanji der Welten und Balken in Karten für Screenreader ausgeblendet; der Balken hat sonst den Namen „Fortschritt“ |
| Rollen | Seitenleiste mit `tablist`; Spalte des Boards als Gruppe mit Namen, Karten in einer Liste aus Einträgen; Befehlspalette mit `aria-current`; die Fläche hinter der Palette ohne Namen, für Screenreader und Tastatur unsichtbar |
| Kontrast | Erfolge und abgeschlossene Kampagnen nur im Zeichen und im Balken blasser; „Bildschirm bleibt an“ und „liest du gerade“ in Tinte; Bereichsfarben von Asa dunkler: #097282, #B83D1A, #7150D3, #88600B, #14755C |
| Bedienung | Flächen der Sterne höchstens 44 Pixel und ohne Überlappung (`starHitSizes`); Explore im Browser fokussierbar |
| CI | Der Browser-Job führt den neuen Test nach dem Kaltstart aus |
| Tests | Vitest für die Flächen der Sterne; Vitest für die Bereichsfarben jeder Welt als Text und hinter Knopftext |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `pnpm verify` | Grün: Lint, Typen, 64 Testdateien mit 1088 Tests, davon 307 für die App, Verträge und Architekturregeln; dazu die bekannte Warnung zu OpenAPI | Grün im Lauf 51841694788: 64 Testdateien mit 1088 Tests |
| SQL-Prüfungen und Java | Unverändert; dieser Schritt ändert weder Datenbank noch Server | Grün gegen PostgreSQL 17; Java 103 und 34 Tests, dazu die Spring-Anwendung mit 239 |
| Browser-Test der Barrierefreiheit | Grün, 6 Schritte und die Prüfung der Konsolen: 139 Prüfungen ohne Verstoß, gegen die Nachbildung der API, in 3 Minuten 40 Sekunden | Grün im ersten Versuch gegen die echte API, PostgreSQL 17 und PowerSync 1.31.1: 140 Prüfungen ohne Verstoß in 4 Minuten 7 Sekunden. Der Browser-Job brauchte damit 23 Minuten 36 Sekunden von 30 |
| Die übrigen vierundzwanzig Browser-Tests | Grün: alle 25 Browser-Tests in einem Durchgang nach einem Neustart des Aufbaus. Im Durchgang davor las `board` noch `aria-selected` (angepasst), und `adaptations` scheiterte, während daneben ein zweiter Test lief | Grün im ersten Versuch |
| Android-Ablauf | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im ersten Versuch; der Tipp auf die neue Mission über ihre Kennung trifft. Die zwei Teile dauerten 5 Minuten 12 Sekunden und 4 Minuten 30 Sekunden |
| iOS | Nicht gebaut | Nicht gebaut |

### Bestehende Tests, die angepasst wurden

Keine Prüfung wurde entfernt oder abgeschwächt.

- `e2e/board.mjs` liest den gewählten Eintrag der Befehlspalette an `aria-current` statt an `aria-selected`.
- `e2e/goals.mjs` liest die Titel der Kampagnen aus ihrem Text (`campaign-name-…`) statt aus dem Namen für Screenreader, den die Karten nicht mehr selbst setzen.
- Der Android-Ablauf tippt die Zeile der neuen Mission über ihre Kennung statt über den Namen „Mission …“; die Kampagne hat dort genau eine Mission.

### Aussagekraft

Lokal, einmalig:

- Vitest erkennt alle 6 eingebauten Fehler: Flächen der Sterne ohne die Teilung durch √2, ohne das Höchstmaß von 44 Pixeln und ohne den Maßstab der Karte; in Asa Fitness und Wissen mit den alten Farben; in Yoru ein Knopftext, der auf den Bereichsfarben zu hell ist.
- Der Browser-Test erkennt alle 6 eingebauten Fehler und nennt jeweils Screen, Regel und Element: einen eigenen Namen an den Karten des Boards, die Seitenleiste ohne Liste der Reiter (schon beim neuen Konto), `aria-selected` in der Befehlspalette, Fitness in Asa mit der alten Farbe (4,28:1 auf Home), Explore ohne Fokus (neues Konto) und blasse Texte offener Erfolge in Progress.

### Bewusste Grenzen

- Schriftgrößen und Screenreader auf iOS und Android prüft dieser Schritt nicht; das bleibt für einen Teil im Emulator.
- axe-core findet nicht alles: Reihenfolge beim Vorlesen, verständliche Texte und die Bedienung mit einem echten Screenreader bleiben ungeprüft.
- Bei sehr vielen Themen nah beieinander werden die Flächen der Sterne kleiner als 24 Pixel.

## 44. Roadmap-Schritt 11, Teil 2: Android mit großer Schrift und Namen für TalkBack

Begonnen am 25. Dezember 2026 nach ADR 0043 (E40), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Teil 1 prüft den Browser; auf Android prüfte bisher nichts, ob die App mit großer Schrift bedienbar bleibt und ob TalkBack für jedes anklickbare Element einen Namen hat.

- Nach dem Abmelden stellt `run.sh` die Schriftgröße des Systems auf 1,3, die größte Stufe von Android 11, startet die App neu und meldet sie mit demselben Konto wieder an (`grosse-schrift-anmelden.yaml`). Der Abgleich bringt die Daten zurück; alle bisherigen Prüfungen bleiben, wie sie waren.
- Danach öffnet `run.sh` über ihre Links Home, Quests, Progress, Explore, Profil, die vier Lenses, eine Kampagne und eine Mission. Jeder Screen muss seine Kennung zeigen.
- `namen-pruefen.mjs` liest das Abbild jedes Screens aus `uiautomator dump`. Jedes anklickbare, aktive Element der App braucht eigenen Text, eine Beschreibung oder Text in einem Kind. Eine Selbstprobe zu Beginn verlangt, dass das Skript ein Element ohne Namen erkennt.
- Fotos und Abbilder jedes Screens liegen im Artefakt `android-e2e`.

Pull Request #28 bringt diesen Teil.

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| `namen-pruefen.mjs` | Selbstprobe grün in beiden Formaten; an kleinen Abbildern von Hand: mit Namen grün, ohne Namen und ohne Elemente der App rot | Selbstprobe grün in beiden Formaten; auf 11 Screens 108 anklickbare Elemente geprüft, alle mit Namen für TalkBack |
| Android mit Schriftgröße 1,3 | Nicht ausgeführt: Hier gibt es kein Android SDK | Grün im dritten Lauf (51858327490): die Anmeldung mit großer Schrift in 30 Sekunden, danach Home, Quests, Progress, Explore, Profil, die vier Lenses, Kampagne und Mission mit ihrer Kennung, zehn über uiautomator gelesen, die Fitness-Lens über Maestro; der neue Teil dauerte knapp 3 Minuten, der Emulator-Job 18 Minuten 32 Sekunden |
| Übrige CI-Jobs | Unverändert; dieser Teil ändert die App nicht | Grün im dritten Lauf: 64 Testdateien mit 1088 Tests, Datenbank und Java wie zuvor, alle fünfundzwanzig Browser-Tests; der Browser-Job brauchte 22 Minuten 17 Sekunden |

### Was die CI fand

- Im ersten Lauf für Pull Request #28 brach GitHub den Browser-Job nach 30 Minuten ab, Sekunden nach dem letzten grünen Test: Allein die Installation von ffmpeg für die Videos dauerte 9 Minuten statt 20 Sekunden. Die Zeitgrenze des Jobs steigt deshalb auf 45 Minuten; die Tests selbst brauchen gut 20.
- Im selben Lauf scheiterte der Emulator-Job noch vor dem neuen Teil: Im Ablauf „Sprache, Wissen und Kampagnen“ blieb ein Tippen auf „Zurück“ in der Sprach-Lens ohne Wirkung, während das Testwerkzeug abstürzte, wie in den Abschnitten 25, 26 und 39.
- Im zweiten Lauf kamen Anmeldung mit großer Schrift, Home, Quests, Progress, Explore und Profil durch; die Fitness-Lens zeigte ihre Kennung nicht. uiautomator liefert kein Abbild, solange sich auf dem Bildschirm etwas bewegt, und in der Fitness-Lens läuft die Uhr der offenen Einheit. Jetzt liest `run.sh` den Bildschirm in diesem Fall über `maestro hierarchy`; `namen-pruefen.mjs` versteht beide Formate, die Selbstprobe prüft beide.

### Bewusste Grenzen

- Ob Text abgeschnitten ist, prüft kein Skript; das zeigen nur die Fotos.
- Geprüft wird ein Gerät, ein Pixel mit Android 11; iOS bleibt ungeprüft, bis es gebaut wird.

## 45. Roadmap-Schritt 12: iOS im Simulator

Begonnen am 26. Dezember 2026 nach ADR 0044 (E41), entschieden nach Hasans Anweisung, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Bis hierher wurde die App für iOS nie gebaut: Hier läuft Linux, und Bauten für iOS brauchen einen Mac. Ob das native Projekt mit SQLCipher, den Benachrichtigungen und den übrigen Modulen übersetzt und startet, war offen. Für öffentliche Repositorys stellt GitHub Mac-Runner ohne Kosten bereit.

- Der neue CI-Job „iOS im Simulator bauen und starten“ läuft auf `macos-26` mit Xcode 26.6 und CocoaPods 1.17.0. Er erzeugt das native Projekt mit `expo prebuild`, installiert die Pods und baut mit `xcodebuild` im Release für den Simulator, nur für arm64, die Architektur der Runner. Xcode signiert den Bau lokal wie bei `expo run:ios`; ein Konto bei Apple braucht es dafür nicht. Während Pods und Bau laufen, fährt der Simulator im Hintergrund hoch.
- `e2e/ios/simulator.sh` prüft, dass SQLCipher im Bau steckt und dass er die Berechtigungen für den Schlüsselbund trägt (`application-identifier` oder `keychain-access-groups`). Dann installiert es die App auf dem ersten iPhone der neuesten iOS-Laufzeit und startet sie. Nach 30 Sekunden muss sie noch laufen, und ihr Protokoll darf weder `Unhandled JS Exception` noch `RCTFatal` oder `Invariant Violation` enthalten. Das Skript meldet, wie lange jeder Teil dauert, und schreibt das Bildschirmfoto verkleinert in den Lauf.
- Scheitert der Bau, zeigt ein eigener Schritt die Fehler aus CocoaPods und xcodebuild als Hinweise im Lauf. Bildschirmfoto, Protokoll der App, die Ausgaben von CocoaPods und xcodebuild und bei einem Absturz die Berichte liegen im Artefakt `ios-simulator`.
- Der Browser-Job fand in diesem Pull Request zu wenig Kontrast (siehe „Was die CI fand“). Das Rot für Warnungen und Systemmeldungen in Sumi ist jetzt `#BE2F29` statt `#C8322B`, das Grün für Erfolge in Asa `#157739` statt `#17803D`. Ein neuer Test der Tokens verlangt für jede Welt, dass Warn-, Erfolgs- und Systemfarbe als Text auf Hintergrund, Fläche und zweiter Fläche 4,5:1 erreichen.
- Der Test der Barrierefreiheit legt dazu eine seit gestern überfällige Quest „Klimmzüge“ an und prüft die Fitness-Lens zusätzlich mit ihr: Auf dem Desktop steht ihr Termin dann in Warnfarbe auf der gewählten Zeile der Liste. Die Prüfung mit „Bankdrücken“ bleibt, wie sie war.

Pull Request #29 bringt diesen Teil.

| Kontrast als Text | Hintergrund | Fläche | Zweite Fläche |
| --- | --- | --- | --- |
| Sumi, Rot bisher `#C8322B` | 5,32 | 4,84 | 4,26 |
| Sumi, Rot jetzt `#BE2F29` | 5,79 | 5,26 | 4,64 |
| Asa, Grün bisher `#17803D` | 4,59 | 5,01 | 4,16 |
| Asa, Grün jetzt `#157739` | 5,16 | 5,63 | 4,68 |

### Tests und wo sie gelaufen sind

| Prüfung | Lokal | GitHub-CI |
| --- | --- | --- |
| Bau für den iOS-Simulator | Nicht ausgeführt: Hier gibt es keinen Mac. Das native Projekt von `expo prebuild` hier angesehen: Berechtigung `aps-environment`, kein Team | Erster Lauf (51865563738) grün: `SHINKA.app` mit 125 MB, ohne Signatur für beide Architekturen des Simulators in 28 Minuten gebaut. Zweiter Lauf (51873738280) grün: nur arm64, 69 MB in 21 Minuten 35 Sekunden, weiter ohne Signatur. Dritter Lauf (51878692633) grün: lokal signiert, mit der Berechtigung `application-identifier`, in 23 Minuten 40 Sekunden, während der Simulator nebenher hochfuhr. Vierter Lauf: Ausstehend |
| Start im Simulator | Nicht ausgeführt; `simulator.sh` mit `bash -n` und shellcheck geprüft | Erster und zweiter Lauf grün nach den damaligen Prüfungen: Die App lief 30 Sekunden nach dem Start auf einem iPhone 17 Pro mit iOS 26.5 ohne Fehler in JavaScript, SQLCipher steckt in 2 Dateien des Baus. Im zweiten Lauf dauerte das Hochfahren 9 Minuten, das Installieren 1½ und der Start gut 1 Minute; das Bildschirmfoto zeigte den Fehler des Schlüsselbunds (siehe unten). Dritter Lauf grün: Der Simulator war schon hochgefahren, nach 18 Sekunden war die App installiert, nach 6 weiteren gestartet; der Schritt brauchte 68 Sekunden statt gut 11 Minuten, der Job gut 31 Minuten. Das Bildschirmfoto zeigt die Anmeldung ohne Fehler. Vierter Lauf: Ausstehend |
| Test der Tokens | Grün; mit dem alten Rot von Sumi oder dem alten Grün von Asa scheitert er | Zweiter Lauf grün |
| `pnpm -s verify` | Grün: Lint, Typen, 64 Testdateien mit 1091 Tests (drei mehr als zuvor), Verträge, OpenAPI, Architekturregeln und ihre Selbstprobe | Zweiter Lauf grün, 64 Testdateien mit 1091 Tests |
| Test der Anpassungen | Grün mit der Prüfung, die auf das Verschwinden der Markierung wartet. Bleibt die Markierung nach dem Zurücknehmen stehen, scheitert er genau dort | Vierter Lauf: Ausstehend |
| Test der Barrierefreiheit | Grün mit 145 Prüfungen, sechs mehr als zuvor. Mit dem alten Rot von Sumi rot, genau an der neuen Stelle: „B Sumi, fitness-Lens (überfällige Quest gewählt)“, zu wenig Kontrast für „gestern“ | Erster Lauf rot (siehe unten); zweiter Lauf grün mit denselben 145 Prüfungen |
| Übrige Browser-Tests, Android, Datenbank, Java | Nicht erneut ausgeführt: Die App ändert sich nur in zwei Farben, und kein anderer Test prüft sie | Erster Lauf grün, der Emulator-Job im ersten Versuch. Zweiter Lauf: alle fünfundzwanzig Browser-Tests, Datenbank und Java grün; der Emulator-Job scheiterte am bekannten Absturz des Testwerkzeugs. Dritter Lauf: Emulator, Datenbank und Java grün, von den Browser-Tests vierundzwanzig; der Test der Anpassungen scheiterte an einer zu frühen Prüfung (siehe unten). Vierter Lauf: Ausstehend |

### Was die CI fand

- Im ersten Lauf für Pull Request #29 baute und startete der neue Job die App für iOS im ersten Versuch.
- Im selben Lauf scheiterte der Test der Barrierefreiheit in Sumi auf dem Desktop: Auf der gewählten Zeile der Sprach-Lens stand „gestern“ in Rot mit 4,26:1 statt mindestens 4,5:1, in der Lens und mit umgedrehter Karteikarte. Der Test lief über Mitternacht (UTC), und die tägliche Quest „Spanisch“, am Vortag mit Termin „heute“ angelegt, war plötzlich überfällig. Diesen Zustand erzeugten die Testdaten bisher nicht. Jetzt ist das Rot dunkler, eine überfällige Quest gehört zu den Testdaten, und der Test der Tokens deckt die drei Statusfarben auf allen Flächen ab. Dabei fiel auf, dass auch das Grün von Asa auf der zweiten Fläche unter 4,5:1 lag.
- Der Job für iOS war im ersten Lauf mit knapp 44 Minuten der langsamste. Ohne ihn endete die CI mit dem Emulator-Job nach gut 31 Minuten; mit ihm dauerte sie gut 12 Minuten länger. Im zweiten Lauf, nur für arm64, dauerte der Bau 21 Minuten 35 Sekunden statt 28 Minuten und der Job gut 37 Minuten. Vom Start im Simulator entfielen 9 Minuten aufs erste Hochfahren; deshalb fährt der Simulator jetzt neben dem Bau hoch. Im dritten Lauf brauchte der Bau so gut 2 Minuten länger, der Start im Simulator aber nur noch 68 Sekunden, und der Job war nach gut 31 Minuten fertig. Vorher wartete er 10 Minuten auf einen freien Mac-Runner; GitHub meldet dafür begrenzte Kapazität.
- Das Bildschirmfoto im zweiten Lauf zeigte die Anmeldung mit dem Hinweis „Lokale Daten ließen sich nicht aufräumen: Calling the 'getValueWithKeyAsync' function has failed → Caused by: A required entitlement isn't present.“ Ohne Signatur erzeugt Xcode für den Simulator keine Berechtigungen, und ohne Berechtigungen verweigert der Schlüsselbund jeden Zugriff. Die App lief weiter und meldete keinen Fehler in JavaScript, deshalb waren beide Läufe grün; ohne Schlüsselbund kann sie aber weder die Sitzung noch den Schlüssel der Datenbank lesen. Jetzt signiert Xcode den Bau lokal wie bei `expo run:ios`, und `simulator.sh` prüft die Berechtigungen, bevor es die App startet. Im dritten Lauf trug der Bau `application-identifier`, und das Bildschirmfoto zeigte die Anmeldung ohne Fehler. Auf echten Geräten ist jeder Bau signiert; dort tritt der Fehler so nicht auf.
- Im dritten Lauf scheiterte der Test der Anpassungen: Nach dem Zurücknehmen einer Anpassung standen Meldung und Termin schon richtig da, die Markierung „Warum sehe ich das?“ aber noch. Sie hängt an einer eigenen Abfrage der Anpassungen und verschwindet manchmal einen Augenblick später; der Test prüfte sofort. Lokal scheiterte derselbe Test schon einmal, während daneben ein zweiter Test lief (Abschnitt 43). Jetzt wartet er, bis die Markierung verschwindet. Mit einem eingebauten Fehler, bei dem sie stehen bleibt, scheitert er weiter genau dort.

### Bewusste Grenzen

- Auf iOS laufen noch keine Abläufe wie mit Maestro auf Android. Geprüft wird nur, dass die App startet und 30 Sekunden ohne Fehler in JavaScript läuft; Anmeldung, Abgleich und die Lenses bleiben auf iOS ungeprüft.
- Gebaut wird nur für den Simulator. Bauten für Geräte, Widgets und Live Activities brauchen das Konto bei Apple (ADR 0035, ADR 0044).
- Ob der Bildschirm nach dem Start richtig aussieht, prüft kein Skript. Das Bildschirmfoto steht deshalb verkleinert im Lauf; den Fehler des Schlüsselbunds fand erst der Blick darauf.
