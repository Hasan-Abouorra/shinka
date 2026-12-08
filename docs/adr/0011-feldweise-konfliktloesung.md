# 0011 Feldweise Konfliktlösung mit Stempeln

- Status: angenommen am 8. Dezember 2026 als E9
- Grundlage: Bestandsaufnahme, Abschnitt 8, Punkt 1; verfeinert die Regel `fields-lww` aus ADR 0005 (R1)

## Kontext

Bis hier gewann je Feld der zuletzt hochgeladene Wert. Nach langer Offline-Zeit konnte so eine alte Änderung eine neuere überschreiben, nur weil sie später ankam.

## Entscheidung

1. Jedes Feld einer Tabelle mit `fields-lww` trägt den Stempel seiner letzten Änderung. Die Stempel stehen in der Spalte `field_versions` (JSON-Objekt), Schlüssel ist das Feld oder seine Feldgruppe.
2. Ein Stempel ist eine hybride logische Uhr (HLC) mit Geräte-ID: `WWWWWWWWWWWWWWW-CCCCC-<geräte-id>` mit Wanduhr in Millisekunden und Zähler. Die feste Breite sorgt dafür, dass der Textvergleich die Reihenfolge ergibt: erst Wanduhr, dann Zähler, dann Geräte-ID als Tie-Breaker.
3. Die HLC läuft nie rückwärts und zieht nach, sobald das Gerät einen neueren Stempel gesehen hat. Eine Änderung, die nach dem Lesen einer anderen entsteht, sortiert deshalb immer danach, auch wenn die eigene Uhr nachgeht.
4. Der Server übernimmt je Stempelschlüssel nur, was neuer ist als sein Stand. Das Ergebnis hängt nur von den Stempeln ab, nicht von Reihenfolge oder Zeitpunkt der Uploads; ein wiederholter Upload ändert nichts. Ist nichts neuer, antwortet er `IGNORED_STALE`; ist nur ein Teil neuer, `APPLIED` mit den Feldern, die auf dem Server neuer waren.
5. Feldgruppen teilen einen Stempel und ändern sich nur gemeinsam: `quests.due` (Tag, Zeitpunkt, Zone, ADR 0014), `quests.payload` (Lens und Nutzlast), `quest_items.payload` (Art und Nutzlast). Ein PATCH sendet die Gruppe vollständig, sonst lehnt der Server ab. Bei PUT fehlen Spalten mit `null`, deshalb gelten fehlende Gruppenfelder dort als `null`. Die Regel 10 aus ADR 0005 geht hierin auf.
6. Unter `*` darf ein Upload einen Stempel für alle geschriebenen Felder senden; der Server speichert ihn je Schlüssel. `id`, `user_id`, `field_versions`, `created_at`, `updated_at` und `payload_version` haben keinen Stempel; sie pflegt der Server.
7. Abweichende Geräteuhren:
   - Die Token-Antwort enthält die Serverzeit. Die App rechnet damit ihre Uhr für Stempel um.
   - Liegt ein Stempel mehr als 5 Minuten nach der Serverzeit, setzt der Server ihn auf die Serverzeit. Mehrere solche Stempel einer Anfrage bekommen steigende Zähler, damit die Reihenfolge eines Geräts erhalten bleibt.
8. Das Profil hat die ID des Kontos. Legen zwei Geräte es gleichzeitig an, schreiben beide dieselbe Zeile, und die Felder werden zusammengeführt.

## Bewusste Grenze

Für Stempel innerhalb von 5 Minuten Abweichung hängt das Ergebnis allein von den Stempeln ab. Bei einer Uhr, die weiter vorgeht, hängt es zusätzlich vom Ankunftszeitpunkt ab: Erst die Begrenzung verhindert, dass ein solches Gerät tage- oder jahrelang gewinnt. Ein Sonderfall bleibt offen: Geht die Antwort auf einen Upload eines solchen Geräts verloren und wiederholt es ihn viel später, kann der begrenzte Stempel eine zwischenzeitliche Änderung eines anderen Geräts überschreiben. Die Uhrkorrektur der App macht solche Stempel selten.

## Folgen für die App (Roadmap-Schritt 3)

- Lokale Änderungen schreiben Werte und Stempel in einer Transaktion. Vorher zieht die App ihre Uhr an den Stempeln der Zeile nach.
- Der Upload-Adapter sendet für jedes berührte Feld den aktuellen Wert und Stempel der lokalen Zeile und ergänzt Feldgruppen aus ihr. Existiert die Zeile lokal nicht mehr, folgt ohnehin ein DELETE.
- JSON-Spalten sendet er als JSON-Objekt, nicht als Text.

## Im Code und geprüft durch

- `packages/core/src/hlc.ts` (Stempel, Uhr, Beispiele für die Reihenfolge) und `sync-policy.ts` (Feldgruppen, `IGNORED_STALE`) mit Vitest-Tests
- `contracts/generated/field-groups.properties`, `stamp-examples.properties` und die Stempelregeln in `sync-protocol.properties`
- `apps/api/shinka-domain`: `FieldStamp`, `FieldGroups`, `StampClock`, `FieldWrites`, `UploadProcessor`; Tests `FieldMergeTest` (jede Reihenfolge von fünf Uploads ergibt dasselbe Ergebnis, Tie-Breaker, lange Offline-Zeit, Feldgruppen, Uhren aus der Zukunft), `FieldStampTest`, `ContractAlignmentTest`
- `db/migrations/V1__initial_schema.sql`: `field_versions` in jeder Tabelle mit einfachen Feldern; `db/tests/v1_sync.sql`
