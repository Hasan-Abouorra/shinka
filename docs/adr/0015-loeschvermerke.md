# 0015 Löschvermerke und ausdrückliche Wiederherstellung

- Status: angenommen am 8. Dezember 2026 als E13
- Grundlage: Bestandsaufnahme, Abschnitte 2.2 und 8, Punkt 5; ergänzt Regel 6 aus ADR 0005

## Kontext

Eine Löschung gewann bisher nur gegen spätere Feldänderungen. Ein verspätetes PUT, etwa die Wiederholung eines Uploads, dessen Antwort verloren ging, hätte eine gelöschte Zeile neu angelegt.

## Entscheidung

1. Jede gelöschte Zeile einer Tabelle mit einfachen Feldern hinterlässt einen Löschvermerk in `tombstones`, auch Zeilen, die per Kaskade mitgelöscht werden, etwa Schritte einer Quest. Das erledigt ein Trigger. Ein zweiter Trigger verhindert jedes Einfügen gegen einen Vermerk.
2. Normale Uploads kommen gegen einen Vermerk nicht an: PUT und PATCH ergeben `IGNORED_DELETED`. Die Domäne prüft das selbst, der Trigger fängt jeden anderen Weg ab.
3. Wiederherstellen ist eine eigene Operation (`POST /v1/sync/restore`, `UploadProcessor.restore`): nur PUT auf Tabellen mit einfachen Feldern; der Vermerk wird entfernt und die Zeile in derselben Transaktion angelegt. Kindzeilen folgen einzeln nach der Elternzeile.
4. Ein Vermerk verschwindet erst, wenn er mindestens 30 Tage alt ist und jedes aktive Gerät des Kontos danach eine leere Upload-Queue gemeldet hat. Dann kann kein Gerät mehr ein altes PUT schicken. Die Meldung kommt mit dem Abruf des Sync-Tokens; die Zeit setzt der Server (`device_sync_states`, `touch_device`). Aufgeräumt wird mit `purge_tombstones`.
5. Abgemeldete und ausgemusterte Geräte dürfen nichts mehr hochladen (`409`). Sie löschen ihre lokalen Daten und melden sich mit neuer Geräte-ID an (ADR 0012).
6. Ein Gerät ohne Kontakt seit 180 Tagen wird ausgemustert (`retire_inactive_devices`), damit ein verlorenes Telefon Vermerke nicht für immer festhält.
7. Löschvermerke und Gerätezustände bleiben auf dem Server; Geräte bekommen sie nicht. Eine Kontolöschung entfernt beide.

## Bewusste Grenze

Meldet sich ein Gerät nach über 180 Tagen wieder, gehen seine dort noch nicht übertragenen Änderungen verloren; die App nennt sie vorher. Die Frist ist ein Startwert und lässt sich ändern.

## Offen für Roadmap-Schritt 2

- `purge_tombstones` und `retire_inactive_devices` regelmäßig ausführen (geplante Aufgabe im Backend).
- Abmelden eines Geräts als Endpunkt und in den Einstellungen („Gerät entfernen“).

## Im Code und geprüft durch

- `apps/api/shinka-domain`: Ports `TombstoneStore` und `DeviceRegistry`, `UploadProcessor.restore`; Test `TombstoneTest`
- `db/migrations/V1__initial_schema.sql`: `tombstones`, `device_sync_states`, Trigger und Funktionen; `db/tests/v1_sync.sql` mit Kaskade, gesperrtem Einfügen, Wiederherstellung, Aufräumregel und Ausmusterung
- `contracts/openapi/shinka-api.yaml`: Geräte-ID bei Upload und Token, Endpunkt für die Wiederherstellung, Antwort `409`
