# 0016 Datenbankzugriff mit JDBC in einem eigenen Modul

- Status: festgelegt am 8. Dezember 2026 in Roadmap-Schritt 2; verfeinert ADR 0010, ändert keine freigegebene Entscheidung
- Grundlage: E1 (Spring Boot schreibt, PostgreSQL speichert), E9 und E13

## Kontext

Der Upload muss in einer Transaktion laufen, jede Operation einzeln scheitern können und die Stempel einer Zeile unter Sperre lesen. Das hängt an PostgreSQL selbst: Trigger, Prüfungen, Sperren, Sicherungspunkte. Ohne Tests gegen eine echte Datenbank wäre das geraten.

## Entscheidung

1. Die Adapter für die Ports der Domäne liegen in `apps/api/shinka-persistence`, mit reinem JDBC und ohne Spring. Spring verdrahtet sie nur: Die Verbindung der laufenden Transaktion liefert eine `ConnectionSource`.
2. Jede Operation eines Uploads läuft in einem Sicherungspunkt (`SavepointBoundary`). Verletzt sie eine Regel der Datenbank, wird nur sie zurückgenommen und `REJECTED`; die übrigen der Anfrage bleiben.
3. Datenfehler (SQLState-Klassen 22 und 23) werden zur Ablehnung der einzelnen Operation, alle anderen Fehler brechen die Anfrage ab, damit die App sie wiederholt.
4. Gründe entstehen nur aus Namen von Prüfungen, Tabellen und Spalten, nie aus der Meldung der Datenbank. Zusätzlich ist `logServerErrorDetail` aus: Das Detail einer Meldung kann die ganze Zeile samt Inhalten enthalten (E10).
5. Spaltennamen in SQL stammen nur aus dem Schema der Datenbank (`SchemaCatalog`, beim Start gelesen); Werte gehen als Parameter hinein und werden in SQL umgewandelt (`?::date`, `?::jsonb`). Ein unbekannter Name aus einem Upload wird abgelehnt, nicht eingesetzt.
6. Das Lesen der Stempel sperrt die Zeile (`SELECT … FOR UPDATE`), danach liest die Domäne den Löschvermerk. So vergleichen zwei gleichzeitige Uploads nie gegen denselben alten Stand, und wer auf eine Löschung warten musste, sieht deren Vermerk.
7. `payload_version` setzt der Adapter aus `payload.v`, `updated_at` die Datenbank. JSON schreibt ein kleiner eigener Schreiber; gelesen wird JSON nur in SQL.

## Folgen

- Die Integrationstests laufen lokal und in der CI gegen PostgreSQL: Jede Testklasse legt ein eigenes Schema an, spielt die echten Migrationen ein und rollt jeden Test zurück. Ohne konfigurierte Datenbank werden sie lokal übersprungen; in der CI schlagen sie dann fehl, und der Job bricht ab, sobald ein Test übersprungen wurde.
- In Spring liefert `TransactionalConnections` die Verbindung der laufenden Transaktion; ohne Transaktion verweigert es sie, statt eine Verbindung offen zu lassen. Die Transaktion führt `CurrentAccount` mit einem `TransactionTemplate`, zusammen mit der Prüfung des Kontos. Nur `config` kennt die Adapter; eine Regel in `ArchitectureTest` hält das fest.
- In der CI bekommt der Java-Job dafür eine eigene PostgreSQL 17.

## Im Code und geprüft durch

- `apps/api/shinka-persistence`: `JdbcRowStore`, `JdbcTombstoneStore`, `JdbcEventStore`, `JdbcUploadErrorLog`, `JdbcDeviceRegistry`, `JdbcAccounts`, `JdbcAccountExport`, `JdbcAccountGate`, `JdbcStampCorrections`, `SavepointBoundary`, `SchemaCatalog`
- `apps/api/shinka-app`: `PersistenceConfig` verdrahtet die Adapter, `SchemaCatalog` erst nach Flyway
- `PostgresUploadTest` mit neun Fällen (Stempel und Termin, Zusammenführung, Löschvermerke mit Kaskade und Wiederherstellung, einzelne Ablehnung ohne Inhalte im Grund, Schutz vor fremden Spaltennamen, Ereignisse genau einmal, Sperre beim Lesen, abgemeldetes Gerät, Schema) und `JsonTest`
- Absichtlich eingebaute Fehler (Sicherungspunkt ohne Rücknahme, Lesen ohne Sperre, Meldung der Datenbank als Grund, ungeprüfte Spaltennamen) werden alle erkannt
