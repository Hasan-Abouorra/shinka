# 0017 Konten, Anmeldung, Geräte, Export und Kontolöschung

- Status: festgelegt am 11. Dezember 2026 in Roadmap-Schritt 2, zweiter Teil; setzt E2, E7, E10 und E13 samt Auflagen um und ändert keine freigegebene Entscheidung
- Grundlage: Freigabe von Schritt 2, Teil 2 mit den Anforderungen zu Kontotrennung, Kontolöschung, Idempotenz und Integrationstests; ADR 0002, 0007, 0012, 0015, 0016

## Kontext

Die App soll über Monate offline laufen, Geräte wechseln, Uploads wiederholen und Konten löschen können, ohne dass sich dabei Daten vermischen, verdoppeln oder zurückkehren. Dafür braucht der Server eigene Konten, eine strenge Prüfung der Anmeldung, eine Geräteverwaltung mit Ablauf, einen Export und eine vollständige Löschung.

## Entscheidung

### Konten und Anmeldung

1. Jedes Konto hat eine eigene Nutzer-ID (UUIDv7). Die API leitet sie nur aus dem geprüften Token ab: Aussteller (`iss`) und Kennung (`sub`) ergeben die Identität, `identities` ordnet sie dem Konto zu. Keine Anfrage enthält eine Nutzer-ID.
2. Tokens des Anmeldedienstes prüft ein eigener Decoder: Signatur über das JWKS des Dienstes, Ablauf, `iss`, `aud` und `sub`. Erlaubt sind ES256 und RS256, keine symmetrischen Verfahren. Die Voreinstellung von Spring Boot kennt nur RS256, Supabase signiert neue Projekte aber mit ES256.
3. Das Konto entsteht beim ersten Aufruf (`POST /v1/account` oder jeder andere Endpunkt), aber nur, wenn der Anmeldedienst den Nutzer noch kennt. So bringt ein Token aus der Zeit vor einer Kontolöschung kein leeres Konto zurück (`401`). Gleichzeitige erste Anmeldungen ergeben ein Konto: Die Identität ist eindeutig, wer verliert, räumt sein angelegtes Konto in derselben Transaktion wieder weg.
4. Für PowerSync stellt die API eigene Sync-Tokens aus (ADR 0002): ES256 mit `kid`, `aud` die URL der PowerSync-Instanz, `sub` die eigene Nutzer-ID, standardmäßig 15 Minuten gültig, höchstens 60. Die öffentlichen Schlüssel stehen unter `/.well-known/jwks.json`; für einen Wechsel veröffentlicht die API weitere öffentliche Schlüssel daneben. Den privaten Schlüssel erzeugt `node tools/generate-sync-key.mjs`, er steht nur in der Umgebung. Sync-Tokens gelten nicht als Anmeldung an der API.

### Geräte

5. Ein Gerät meldet sich mit dem ersten Abruf eines Sync-Tokens an. Die Geräteverwaltung zeigt nur eigene Geräte mit Zustand und Ablaufdatum; Entfernen und Abmelden wirken nur auf eigene Geräte, sonst `404`.
6. Die 180-Tage-Regel setzt der Server bei jedem Kontakt und jedem Upload selbst durch (`device_is_revoked`), nicht erst die Wartungsaufgabe. Das abgelaufene Gerät wird dabei ausgemustert, und das bleibt gespeichert, auch wenn die Anfrage mit `409` endet.
7. Nach 150 Tagen ohne Kontakt vermerkt die Wartungsaufgabe einen Hinweis; die Geräteverwaltung zeigt ihn als `EXPIRING`. Eine Benachrichtigung an das Gerät selbst braucht Push und folgt später.

### Export

8. `GET /v1/account/export` liefert alle Daten des Kontos als JSON-Datei: jede Tabelle mit `user_id`, jede Zeile genau einmal und in fester Reihenfolge, keine Zeile eines anderen Kontos. Neue Tabellen erfasst der Export ohne Änderung am Code.
9. Vokabeln als CSV folgen mit den Vokabeltabellen des Sprachmoduls (ADR 0008). Bis dahin gibt es keine Vokabeln, die fehlen könnten.

### Kontolöschung

10. `DELETE /v1/account` sperrt das Konto sofort und meldet alle Geräte ab (`account_deleted`). Danach gibt es weder Sync-Tokens noch Uploads noch Export (`403`). Eine Wiederholung liefert denselben Zeitpunkt; ohne Konto kommt `404`.
11. Die Wartungsaufgabe löscht danach zuerst die Identität beim Anmeldedienst (endgültig, nicht nur deaktiviert), dann Konto und alle Daten in einer Transaktion. Jede Tabelle mit `user_id` hängt per `ON DELETE CASCADE` am Konto, auch Geräte, Identitäten, Löschvermerke, Korrekturen von Stempeln und abgelehnte Uploads. `db/tests/v1_accounts.sql` lässt keine Tabelle ohne diese Kaskade zu. Scheitert der Anmeldedienst, bleibt das Konto gesperrt und wird beim nächsten Lauf erneut versucht.
12. Die Frist zwischen Löschanfrage und Löschung ist einstellbar und steht auf 0, weil es keinen Widerruf gibt. Gesetzliche Aufbewahrungspflichten fallen im MVP nicht an: Es gibt weder Zahlungen noch Rechnungen. Kommen sie, werden die betroffenen Daten getrennt und mit eigener Frist aufbewahrt. Für Backups und Logs gelten die Löschfristen aus ADR 0004. PowerSync entfernt gelöschte Zeilen über die Replikation; die Kompaktierung des Sync-Speichers gehört zum Betrieb (ADR 0003).

### Idempotenz, Wartung, Fehler

13. Anmeldung, Löschanfrage, endgültige Löschung, Export sowie Entfernen und Abmelden von Geräten lassen sich beliebig wiederholen, ohne doppelte Konten, Löschungen oder Exportdaten.
14. Die Wartungsaufgaben laufen alle 15 Minuten in dieser Reihenfolge: ausmustern, warnen, Löschvermerke aufräumen, Konten löschen. Jede läuft in einer eigenen Transaktion unter einer Advisory-Sperre, damit zwei Instanzen sie nicht gleichzeitig ausführen. Das Protokoll nennt nur Anzahlen.
15. Fehler kommen als Problem Details mit einem Typ, an dem die App den Fall erkennt (`/probleme/konto-gesperrt`, `/probleme/geraet-abgemeldet`, `/probleme/anmeldung-unbekannt` und andere). Die Texte enthalten keine Werte aus der Anfrage.

## Folgen

- Die API braucht den Secret Key von Supabase für zwei Aufrufe: prüfen, ob es einen Nutzer noch gibt, und ihn löschen. Fällt Supabase aus, scheitert nur die erste Anmeldung eines neuen Nutzers (`503`); bestehende Konten arbeiten weiter.
- Ein abgemeldetes Gerät kann bis zum Ablauf seines Sync-Tokens noch herunterladen, höchstens 15 Minuten mit der Voreinstellung. Hochladen kann es sofort nicht mehr.
- Offen und nicht Teil dieser Entscheidung: Widerruf einer Löschanfrage, erneute Anmeldung vor der Löschung, Push für die Warnung an das Gerät selbst, Begrenzung der Anfragen.

## Im Code und geprüft durch

- `apps/api/shinka-domain`: `Accounts`, `AccountPurge`, `AccountExport`, `Devices`, `SyncTokens`, Port `IdentityProviderAdmin`; Tests `AccountsTest`, `DevicesAndTokensTest`, `DeviceGenerationTest`
- `apps/api/shinka-persistence`: `JdbcAccounts`, `JdbcDeviceRegistry`, `JdbcAccountExport`, `JdbcAccountGate`; `PostgresAccountsTest` mit zwei gleichzeitigen Verbindungen, fremden IDs, vollständiger Löschung und dem Ablauf nach 181 Tagen
- `apps/api/shinka-app`: `SecurityConfig`, `CurrentAccount`, `AccountController`, `SyncController`, `DeviceController`, `JwksController`, `SyncTokenSigner`, `SupabaseAdmin`, `MaintenanceJobs`, `ApiErrors`; HTTP-Tests mit echtem Webserver gegen PostgreSQL (`AuthenticationTest`, `AccountApiTest`, `SyncApiTest`, `DeviceApiTest`, `MaintenanceJobsTest`) und `OpenApiContractTest`
- `db/tests/v1_accounts.sql` und Prüfung 13 in `db/tests/v1_sync.sql`
- `contracts/openapi/shinka-api.yaml`: alle Endpunkte mit Antworten `401`, `403`, `404`, `409` und `503`
