# Technische Bestandsaufnahme

- Stand: 8. Dezember 2026, Branch `schritt-1-bestandsaufnahme`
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
| Spring-Modul | Sicherheitskonfiguration, Schema-Prüfung, ArchUnit- und Paritätstest sind geschrieben, aber nie gebaut worden: Maven Central war in der Arbeitsumgebung gesperrt, und die CI ist noch nicht gelaufen. Schema-Prüfung und Paritätstest wurden gegen nachgebaute Schnittstellen der Bibliotheken übersetzt. |
| Expo-App | Ein Platzhalter-Screen; Typprüfung, Web-Build und Darstellung im Browser geprüft. iOS- und Android-Builds wurden nie erstellt. |
| Designsystem | Nur Tokens (Farben der drei Welten, Typografie, Bewegung); noch keine Komponenten. |
| CI | Workflow mit drei Jobs, mit actionlint und shellcheck geprüft, aber noch nie gelaufen. |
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

## 6. Qualität und Aussagekraft der Tests

Stark: der feste Testsatz der Typerkennung, Paritätstests auf gemeinsamen Dateien, SQL-Prüfungen gegen echtes PostgreSQL, die Selbstprobe der Architekturregeln und Gegenproben. Absichtlich eingebaute Fehler wurden jeweils erkannt, etwa eine gelockerte Entscheidungsregel der Typerkennung (5 Tests schlagen an) oder die alte Migration ohne Besitzbindung.

Schwach: Die Upload-Verarbeitung läuft nur gegen Fakes im Speicher. Es gibt keine Integrationstests für Spring mit Datenbank, keine UI-Tests, keine Zwei-Geräte-Tests und kein Maß für die Abdeckung.

## 7. Expo-Projekt und Plattformen

SDK 58, React Native 0.88 und Expo Router sind eingerichtet; Web-Build und Darstellung sind geprüft. Es fehlen Bundle-ID und Paketname, Icons, Splash, `eas.json` und ein Development Build. Der Platzhalter sollte sich mit Expo Go auf einem Android-Telefon öffnen lassen (`pnpm --filter @shinka/app start`), das ist aber ungeprüft. Sobald PowerSync, OP-SQLite und SecureStore dazukommen, reicht Expo Go nicht mehr.

## 8. Offene Entscheidungen

1. **Felder nach langer Offline-Zeit:** wie bisher der zuletzt hochgeladene Wert, oder der zuletzt geänderte mit Zeitstempel je Feld. Das verfeinert die Konfliktregel aus R1.
2. **Verschlüsselung im Web:** ohne Verschlüsselung mit klarem Hinweis, oder Schlüssel nur nach Anmeldung, dann startet die Web-App offline nur mit gültiger Sitzung.
3. **Ritual und GRW:** Das Konzept nennt den Typ Ritual mit der Stat GRW, das MVP hat vier Lenses und Allgemein. Ohne Ritual-Lens bekommt GRW im MVP keine XP.
4. **Uhrzeit für Termine:** eigene Spalte für die Uhrzeit oder nur der Tag.
5. **Löschvermerke auf dem Server**, damit ein spätes PUT eine gelöschte Zeile nicht zurückholt.

## 9. Offene Aufgaben für Roadmap-Schritt 1, nach Priorität

Mit diesem Stand erledigt: Typerkennung und FSRS, jeweils mit Tests.

1. CI zum ersten Mal ausführen und Spring-Modul, Java-Parität und ArchUnit grün bekommen. Blockiert, bis das Repository auf GitHub liegt.
2. Entscheidungen 1, 3 und 4 klären, weil sie Kern und Schema betreffen.
3. Upload-Vertrag um die Transaktionsklammer erweitern (OpenAPI und Domäne), damit Schritt 2 darauf aufbauen kann.
4. Je nach Entscheidung: Ritual-Signale in der Typerkennung, Uhrzeit im Datenmodell.

## Quellen

- PowerSync, Data Encryption: https://docs.powersync.com/client-sdks/advanced/data-encryption
- PowerSync, `@powersync/op-sqlite`: https://www.npmjs.com/package/@powersync/op-sqlite
- PowerSync, Implementing Schema Changes (Replica Identity): https://docs.powersync.com/maintenance-ops/implementing-schema-changes
- PowerSync Service, Issue 397 (Replica Identity): https://github.com/powersync-ja/powersync-service/issues/397
- Spring Security, OAuth 2.0 Resource Server JWT: https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html
