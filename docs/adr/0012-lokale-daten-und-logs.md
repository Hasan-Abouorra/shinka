# 0012 Lokale Daten: Verschlüsselung, vollständiges Löschen, keine Inhalte in Logs

- Status: angenommen am 8. Dezember 2026 als E10
- Grundlage: Bestandsaufnahme, Abschnitte 2.1 und 8, Punkt 2; ergänzt ADR 0004

## Entscheidung

1. Auf iOS und Android ist die lokale Datenbank verschlüsselt: SQLCipher über `@powersync/op-sqlite`. Der Schlüssel entsteht zufällig auf dem Gerät und liegt im Schlüsselbund bzw. im Keystore, nur für dieses Gerät.
2. Im Web bleibt die lokale Datenbank im MVP unverschlüsselt. Die App öffnet sie trotzdem über denselben Weg mit optionalem Schlüssel (`LOCAL_ENCRYPTION` im Kern). Das Web-SDK von PowerSync kann verschlüsseln (ChaCha20 als Standard); offen ist ein sicherer Ort für den Schlüssel im Browser. Achtung beim späteren Einschalten: Seit `@powersync/web` 2.0 gehört der Schlüssel in die `database`-Optionen. Ein Schlüssel auf oberster Ebene wird ignoriert, und die Datenbank bleibt unverschlüsselt.
3. Beim Abmelden, beim Kontowechsel und wenn der Server das Gerät abgemeldet hat, verschwinden alle lokalen Daten: Sync-Verbindung, Schlüssel, Datenbank samt Upload-Queue, Geräte-ID, Sitzung, Caches und temporäre Dateien. Zuerst geht der Schlüssel, damit die Datenbank sofort unlesbar ist, auch wenn das Löschen unterbrochen wird.
4. Nicht übertragene Änderungen gehen nie stillschweigend verloren (Auflage zu E13): Beim Abmelden und Kontowechsel bietet die App an, sie erst hochzuladen oder zu exportieren. Hat der Server das Gerät abgemeldet, sichert sie sie vorher in einem Rettungspaket, das den Neuabgleich übersteht, und bietet danach Übernahme oder Export an. Beim Server meldet sie das Gerät ab, damit es keine Löschvermerke mehr festhält (ADR 0015).
5. Gehört die lokale Datenbank einem anderen Konto als die Sitzung, etwa nach einem abgebrochenen Kontowechsel, löscht die App alles, bevor sie etwas öffnet. Daten zweier Konten kommen nie zusammen.
6. Keine Inhalte in Logs, Absturzberichten oder Caches:
   - Die App loggt nur über `safeForLog`: Struktur wie IDs, Tabellen und Status bleiben, Titel, Notizen, Nutzlasten und Tokens werden ersetzt. Unbekannte Felder bleiben standardmäßig draußen.
   - Java-Objekte mit Nutzerdaten nennen in `toString()` nur Spaltennamen (`UploadOperation`).
   - Die API behält die Standard-Header von Spring Security, darunter `Cache-Control: no-store`.
   - Absturzberichte, falls später eingeführt, gehen vorher durch dieselbe Filterung (Auflage R3: neuer Unterauftragsverarbeiter).

## Abnahmekriterien für Roadmap-Schritt 3

- Für jeden Eintrag in `LOCAL_DATA` gibt es einen Adapter, und ein Test prüft das.
- Nach Abmelden oder Kontowechsel findet die App keine Datei, keinen Schlüssel und keinen Cache des alten Kontos.
- Ein Test meldet sich mit Konto A an, legt Daten an, wechselt zu Konto B und findet keine Daten von A.
- Lokale Logs enthalten bei einem Testlauf mit erkennbaren Texten keinen dieser Texte.

## Im Code und geprüft durch

- `packages/core/src/local-data.ts` (Verschlüsselung je Plattform, Löschplan, Schutz vor gemischten Konten) und `log-safety.ts`, jeweils mit Vitest-Tests
- `apps/api/shinka-domain`: `UploadOperation.toString()`, Test `UploadOperationTest`
- `apps/api/shinka-app`: Kommentar in `SecurityConfig`; ein Test der Header folgt mit den Endpunkten in Schritt 2

## Quellen

- PowerSync, Data Encryption: https://docs.powersync.com/client-sdks/advanced/data-encryption
