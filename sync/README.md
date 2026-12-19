# Sync Streams

Hier liegen die Sync Streams für PowerSync (ADR 0018). Sie sind versioniert und werden mit der App ausgerollt (ADR 0001, ADR 0003).

- `sync-config.yaml` liest PowerSync zusammen mit `infra/powersync/service.yaml` aus demselben Verzeichnis.
- Die Publikation und die Leserechte der Replikationsrolle stehen in `infra/powersync/source-setup.sql`, nicht in Flyway.
- Eine neue verteilte Tabelle braucht einen Eintrag in der Migration, hier und in `source-setup.sql`. `packages/sync/test/sync-config.test.ts` prüft, dass alles zusammenpasst, mit dem Compiler der PowerSync-Version aus der CI (1.31.1, Compiler 0.45.3).

Was gilt:

- Jedes Gerät erhält nur Zeilen mit der eigenen `user_id` (ADR 0005).
- Wie jede Tabelle synchronisiert wird, steht in `contracts/generated/sync-policies.properties`. Tabellen mit `local-only`, etwa der FSRS-Kartenzustand, werden nie verteilt. Tabellen mit `server-managed` wie `tombstones` und `device_sync_states` bleiben ebenfalls auf dem Server.
- Das Sync-Token stellt die eigene API aus (`POST /v1/sync/token`, ADR 0002 und 0017): ES256 mit `kid`, standardmäßig 15 Minuten gültig, höchstens 60. `sub` ist die eigene Nutzer-ID; danach filtern die Sync Streams, und sie liefern nur Daten von Konten mit Status `active` (ADR 0017). PowerSync prüft das Token über `https://<api>/.well-known/jwks.json` und erwartet als `aud` die URL der Instanz (`SHINKA_SYNC_AUDIENCE`). Beim Abruf meldet die App ihre Geräte-ID und die Zahl wartender Uploads; die Antwort enthält die Serverzeit.
- Kosten und Lizenz von PowerSync stehen in ADR 0003, geprüft am 18. Dezember 2026.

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
- Antwortet die API mit `409`, ist das Gerät abgemeldet oder nach 180 Tagen ohne Kontakt abgelaufen.
  - Vorgesehen (ADR 0012, ADR 0015): Die App sichert noch nicht übertragene Änderungen im Rettungspaket, löscht die übrigen lokalen Daten, meldet sich mit neuer Geräte-ID an und lädt alles neu. Alte Uploads der vorherigen Gerätegeneration lehnt der Server ab.
  - Umgesetzt in Teil 2 (ADR 0019): Die App sichert Ungesendetes, löscht alles andere und bietet das Paket nach der nächsten Anmeldung desselben Kontos zum Übernehmen an.
- Antwortet die API mit `403` und dem Typ `/probleme/konto-gesperrt`, liegt eine Löschanfrage vor; mit `401` und `/probleme/anmeldung-unbekannt` gibt es das Konto nicht mehr. In beiden Fällen meldet sich die App ab und löscht die lokale Datenbank.
