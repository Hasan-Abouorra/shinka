# Sync Streams

Hier liegen ab Roadmap-Schritt 3 die Sync Streams für PowerSync. Sie sind versioniert und werden mit der App ausgerollt (ADR 0001, ADR 0003).

Was dann gilt:

- Jedes Gerät erhält nur Zeilen mit der eigenen `user_id` (ADR 0005).
- Wie jede Tabelle synchronisiert wird, steht in `contracts/generated/sync-policies.properties`. Tabellen mit `local-only`, etwa der FSRS-Kartenzustand, werden nie verteilt. Tabellen mit `server-managed` wie `tombstones` und `device_sync_states` bleiben ebenfalls auf dem Server.
- Das Sync-Token stellt die eigene API aus, höchstens 60 Minuten gültig (ADR 0002). Beim Abruf meldet die App ihre Geräte-ID und die Zahl wartender Uploads; die Antwort enthält die Serverzeit.
- Vor der Anbindung werden Kosten und Lizenz von PowerSync geprüft und in ADR 0003 festgehalten.

## Feldweise Konfliktlösung (ADR 0011)

- `field_versions` wird mitsynchronisiert. Die App zieht ihre hybride Uhr an den Stempeln einer Zeile nach, bevor sie die Zeile ändert.
- Lokale Änderungen schreiben Werte und Stempel in einer Transaktion. Die Uhr der App läuft mit der Serverzeit aus der Token-Antwort.
- Der Upload-Adapter sendet für jedes berührte Feld den aktuellen Wert und Stempel der lokalen Zeile. Feldgruppen (`contracts/generated/field-groups.properties`) ergänzt er vollständig aus der lokalen Zeile, weil PowerSync bei PATCH nur geänderte Spalten liefert.
- JSON-Spalten liegen in SQLite als Text; der Adapter sendet sie als JSON-Objekt.
- `IGNORED_STALE` ist kein Fehler: Der Server hatte schon einen gleich alten oder neueren Stand, und der nächste Sync bringt ihn aufs Gerät.

## Löschungen (ADR 0015)

- Löschungen erreichen die Geräte über die Replica Identity der Tabellen. Zeitpunkte kommen als ISO-Text an.
- Eine gelöschte Zeile hinterlässt auf dem Server einen Löschvermerk. Ein späteres PUT oder PATCH darauf ergibt `IGNORED_DELETED`.
- Rückgängig machen geht nur über `POST /v1/sync/restore`, nicht über die Upload-Queue.
- Antwortet die API mit `409`, ist das Gerät abgemeldet. Die App löscht dann alle lokalen Daten und meldet sich mit neuer Geräte-ID an (ADR 0012).
