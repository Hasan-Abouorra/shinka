# 0015 Löschvermerke und ausdrückliche Wiederherstellung

- Status: angenommen am 8. Dezember 2026 als E13; der Ablauf von Geräten mit Auflagen freigegeben am selben Tag
- Grundlage: Bestandsaufnahme, Abschnitte 2.2 und 8, Punkt 5; ergänzt Regel 6 aus ADR 0005

## Kontext

Eine Löschung gewann bisher nur gegen spätere Feldänderungen. Ein verspätetes PUT, etwa die Wiederholung eines Uploads, dessen Antwort verloren ging, hätte eine gelöschte Zeile neu angelegt.

## Entscheidung

1. Jede gelöschte Zeile einer Tabelle mit einfachen Feldern hinterlässt einen Löschvermerk in `tombstones`, auch Zeilen, die per Kaskade mitgelöscht werden, etwa Schritte einer Quest. Das erledigt ein Trigger. Ein zweiter Trigger verhindert jedes Einfügen gegen einen Vermerk.
2. Normale Uploads kommen gegen einen Vermerk nicht an: PUT und PATCH ergeben `IGNORED_DELETED`. Die Domäne prüft das selbst, der Trigger fängt jeden anderen Weg ab.
3. Wiederherstellen ist eine eigene Operation (`POST /v1/sync/restore`, `UploadProcessor.restore`): nur PUT auf Tabellen mit einfachen Feldern; der Vermerk wird entfernt und die Zeile in derselben Transaktion angelegt. Kindzeilen folgen einzeln nach der Elternzeile.
4. Ein Vermerk verschwindet erst, wenn er mindestens 30 Tage alt ist und jedes aktive Gerät des Kontos danach eine leere Upload-Queue gemeldet hat. Dann kann kein Gerät mehr ein altes PUT schicken. Die Meldung kommt mit dem Abruf des Sync-Tokens; die Zeit setzt der Server (`device_sync_states`, `touch_device`). Aufgeräumt wird mit `purge_tombstones`.
5. Abgemeldete und ausgemusterte Geräte dürfen nichts mehr hochladen (`409`). Sie löschen ihre lokalen Daten und melden sich mit neuer Geräte-ID an (ADR 0012).
6. Ein Gerät ohne Kontakt seit 180 Tagen wird ausgemustert, damit ein verlorenes Telefon Vermerke nicht für immer festhält. Kontakt und Upload prüfen das selbst (`device_is_revoked`); die Wartungsaufgabe räumt alle übrigen auf (`retire_inactive_devices`).
7. Löschvermerke und Gerätezustände bleiben auf dem Server; Geräte bekommen sie nicht. Eine Kontolöschung entfernt beide.

## Auflagen zum Ablauf von Geräten

1. Nach 150 Tagen ohne Kontakt bekommt ein Gerät einen Hinweis mit Ablaufdatum (`mark_expiring_devices`): per Push an das Gerät, sobald es Push gibt, und in der Geräteverwaltung aller anderen Geräte des Kontos. Meldet es sich, endet der Hinweis.
2. Nach 180 Tagen ist die Sync-Berechtigung ungültig, durchgesetzt auf dem Server: kein Sync-Token, kein Upload, keine Wiederherstellung (`409`). Eine abgemeldete Geräte-ID wird nie wieder aktiv.
3. Meldet sich das Gerät später, gleicht es vollständig neu ab, mit neuer Geräte-ID.
4. Uploads der vorherigen Gerätegeneration werden abgelehnt: Anfragen mit der alten Geräte-ID scheitern ganz, und jede Änderung, deren Stempel von einem abgemeldeten Gerät stammt und etwas ändern würde, wird abgelehnt, auch unter einer neuen Geräte-ID. Gelöschtes bleibt gelöscht. Veraltete Stempel, die ohnehin nichts ändern, gelten nicht als Fehler.
5. Nicht übertragene Änderungen gehen nie stillschweigend verloren: Die App sichert sie vor dem Löschen in einem Rettungspaket und bietet nach dem Neuabgleich an, sie als neue Änderungen zu übernehmen oder zu exportieren (ADR 0012).
6. Ein Löschvermerk entfällt erst, wenn ihn kein gültiges Gerät mehr braucht (Punkt 4 oben).

## Umgesetzt in Roadmap-Schritt 2 (ADR 0017)

- Die Wartungsaufgaben führen `retire_inactive_devices`, `mark_expiring_devices` und `purge_tombstones` alle 15 Minuten aus.
- Die 180-Tage-Regel hing anfangs am Lauf der Wartungsaufgabe; ein Gerät, das sich vor dem nächsten Lauf meldete, wäre durchgekommen. Seit dem zweiten Teil von Schritt 2 prüfen Token-Abruf und Upload sie selbst.
- Geräte entfernen und abmelden: `DELETE /v1/devices/{id}` und `POST /v1/devices/{id}/sign-out`. Die Einstellungen der App folgen mit Schritt 3.

## Im Code und geprüft durch

- `apps/api/shinka-domain`: Ports `TombstoneStore` und `DeviceRegistry`, `UploadProcessor.restore`; Tests `TombstoneTest` und `DeviceGenerationTest` (alte Geräte-ID, alte Generation unter neuer ID, Gelöschtes und nie Übertragenes, veraltete Stempel, Neuerfassung)
- `db/migrations/V1__initial_schema.sql`: `tombstones`, `device_sync_states`, Trigger und Funktionen; `db/tests/v1_sync.sql` mit Kaskade, gesperrtem Einfügen, Wiederherstellung, Aufräumregel und Ausmusterung
- `contracts/openapi/shinka-api.yaml`: Geräte-ID bei Upload und Token, Endpunkt für die Wiederherstellung, Antwort `409`
- `apps/api/shinka-app`: `MaintenanceJobs`; HTTP-Tests `SyncApiTest` (abgemeldetes und abgelaufenes Gerät, Wiederherstellung) und `MaintenanceJobsTest`; `db/tests/v1_sync.sql` Prüfung 13 für die 180-Tage-Regel ohne Wartungsaufgabe
