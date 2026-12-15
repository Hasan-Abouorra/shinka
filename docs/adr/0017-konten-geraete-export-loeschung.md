# 0017 Konten, Anmeldung, Geräte, Export und Kontolöschung

- Status: festgelegt am 11. Dezember 2026 in Roadmap-Schritt 2, zweiter Teil; freigegeben am 13. Dezember 2026 als E14 mit den Festlegungen unten; ergänzt am selben Tag um gleichzeitige Löschläufe (Punkte 23 bis 27) nach dem Prüfauftrag zu parallelen Wartungsaufgaben; setzt E2, E7, E10 und E13 samt Auflagen um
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
9. Vokabeln gibt es zusätzlich als CSV, für die Weiterverwendung in anderen Programmen. Der Endpunkt entsteht mit den Vokabeltabellen des Sprachmoduls (ADR 0008); vorher gibt es keine Vokabeln, die fehlen könnten.
10. Vor der Löschbestätigung bietet die App den Export verpflichtend an: alle Daten als JSON, Vokabeln zusätzlich als CSV. Der Nutzer kann ablehnen. Bis zur Bestätigung funktioniert der Export; danach gibt es nichts mehr zu exportieren.

### Kontolöschung

11. Es gibt keine Frist und keinen Widerruf. `DELETE /v1/account` sperrt das Konto, meldet alle Geräte ab (`account_deleted`) und löscht in derselben Anfrage endgültig: zuerst die Identität beim Anmeldedienst (endgültig, nicht nur deaktiviert), dann Konto und alle Daten. Die Antwort sagt `deleted`. Eine Wiederholung danach ergibt `404`, was für die App ebenfalls „gelöscht“ heißt.
12. Scheitert der Anmeldedienst, bleibt das Konto gesperrt (`403` für Sync-Tokens, Uploads, Export und Geräteverwaltung), die Antwort sagt `deletion_requested`, und der Versuch wird am Konto vermerkt (`purge_attempts`, `last_purge_failure_at`) und protokolliert. Die Wartungsaufgabe wiederholt die Löschung, jedes Konto in einer eigenen Transaktion, damit ein gescheitertes die übrigen nicht aufhält. Steht eine Löschung länger als eine Stunde aus, meldet das Protokoll einen Fehler.
13. Jede Tabelle mit `user_id` hängt per `ON DELETE CASCADE` am Konto, auch Geräte, Identitäten, Löschvermerke, Korrekturen von Stempeln und abgelehnte Uploads. `db/tests/v1_accounts.sql` lässt keine Tabelle ohne diese Kaskade zu.
14. Sitzungen und Tokens: Das Löschen beim Anmeldedienst beendet dort alle Sitzungen. Ein Zugangstoken des Anmeldedienstes bleibt technisch bis zu seinem Ablauf gültig, die API lehnt es aber ab (`401`). Sync-Tokens lassen sich nicht einzeln zurückrufen: Neue gibt es ab der Anfrage nicht mehr, ausgestellte laufen nach höchstens 15 Minuten ab, und die Daten dahinter sind dann schon gelöscht. In Schritt 3 synchronisieren die Sync Streams nur Konten mit Status `active`.

### Löschkonzept für Backups und Aufbewahrung

15. Backups: Gelöschte Konten stehen noch in Backups, bis diese ablaufen. Die Frist der Backups legt ADR 0004 vor dem Store-Start fest; sie steht in der Datenschutzerklärung.
16. Wird ein Backup zurückgespielt, wiederholt der Betrieb alle Löschungen seit dem Zeitpunkt des Backups. Dafür schreibt jede Löschung eine Löschquittung ins Protokoll: interne Nutzer-ID und Zeitpunkt, keine Identität, keine E-Mail, keine Inhalte. Protokolle werden mindestens so lange aufbewahrt wie das älteste Backup.
17. Gesetzliche Aufbewahrungspflichten fallen im MVP nicht an: Es gibt weder Zahlungen noch Rechnungen. Kommen sie, liegen die betroffenen Unterlagen getrennt vom Konto, etwa beim Zahlungsdienst, mit eigener Frist; die Kontolöschung erfasst sie dann nicht. PowerSync entfernt gelöschte Zeilen über die Replikation; die Kompaktierung des Sync-Speichers gehört zum Betrieb (ADR 0003).

### Idempotenz, Wartung, Fehler

18. Anmeldung, Löschanfrage, endgültige Löschung, Export sowie Entfernen und Abmelden von Geräten lassen sich beliebig wiederholen, ohne doppelte Konten, Löschungen oder Exportdaten.
19. Ist der Anmeldedienst bei der ersten Anmeldung nicht erreichbar, bricht die Anmeldung mit `503` ab: verständlicher Hinweis, `Retry-After: 30`, nichts angelegt. Ein neuer Versuch ist jederzeit möglich.
20. Die Wartungsaufgaben laufen alle 15 Minuten in dieser Reihenfolge: ausmustern, warnen, Löschvermerke aufräumen, gescheiterte Kontolöschungen wiederholen. Die Aufgaben in SQL laufen unter einer Advisory-Sperre, damit zwei Instanzen sie nicht gleichzeitig ausführen; Kontolöschungen reserviert jeder Lauf einzeln (Punkte 23 bis 27). Das Protokoll nennt Anzahlen und Löschquittungen (Punkt 16), keine Inhalte.
21. Fehler kommen als Problem Details mit einem Typ, an dem die App den Fall erkennt (`/probleme/konto-gesperrt`, `/probleme/geraet-abgemeldet`, `/probleme/anmeldung-unbekannt`, `/probleme/dienst-nicht-erreichbar` und andere). Die Texte enthalten keine Werte aus der Anfrage.
22. Die Warnung nach 150 Tagen in der Geräteverwaltung reicht für das MVP; Push folgt später.

### Gleichzeitige Löschläufe und Abbrüche

Nachtrag vom 13. Dezember 2026. Mehrere Instanzen der API können die Wartungsaufgabe zugleich ausführen, und die Löschanfrage löscht selbst sofort. Ohne Absprache konnten so zwei Läufe dieselbe offene Löschung bearbeiten. Das Ergebnis blieb richtig, weil jeder Schritt wiederholbar ist, aber der Anmeldedienst wurde doppelt aufgerufen, und eine wiederholte Löschanfrage während einer laufenden Löschung endete mit `500`.

23. Jeder Versuch reserviert sein Konto zu Beginn seiner Transaktion mit einer Zeilensperre auf `users` (`FOR UPDATE SKIP LOCKED`, nur bei Status `deletion_requested`). Ein zweiter Lauf wartet nicht, sondern überspringt das Konto; die Löschanfrage antwortet in diesem Fall `deletion_requested`. Eine Advisory-Sperre für den ganzen Lauf kommt nicht in Frage: Sie müsste über viele Transaktionen gehalten werden, bliebe nach einem Fehler an einer Verbindung im Pool hängen und deckte die sofortige Löschung in der Anfrage nicht ab.
24. Die Reservierung endet immer mit der Transaktion: nach Erfolg, nach einem Fehler und beim Abbruch des Prozesses, weil PostgreSQL mit der Verbindung auch die Sperre beendet. Hängt ein Lauf oder ist sein Rechner nicht mehr erreichbar, beendet PostgreSQL die Sitzung nach zwei Minuten ohne Anweisung (`idle_in_transaction_session_timeout`, nur für diese Transaktion gesetzt). Ein Aufruf beim Anmeldedienst dauert höchstens etwa 15 Sekunden; ohne diese Grenze hielte erst TCP-Keepalive die Sperre auf, mit den Voreinstellungen von Linux nach gut zwei Stunden.
25. Der Auftrag selbst steht im Konto (`deletion_requested`) und verschwindet erst mit der erfolgreichen Löschung. Ein abgebrochener Lauf verliert also keinen Auftrag; der nächste Lauf nimmt ihn auf.
26. Die Wartungsaufgabe nimmt zuerst Löschungen ohne Fehlversuch, dann die am längsten nicht versuchten (`last_purge_failure_at`). So hält ein Konto, dessen Löschung immer wieder scheitert, die übrigen nicht auf, auch wenn mehr Löschungen ausstehen, als ein Lauf bearbeitet.
27. Eine wiederholte Löschanfrage während einer laufenden Löschung wartet deren Ende ab. Ist das Konto danach gelöscht, antwortet die API `404` wie bei jeder späteren Wiederholung, sonst wie bei der ersten Anfrage. Hat der Anmeldedienst schon gelöscht und ist danach die Transaktion in PostgreSQL gescheitert, löst der nächste Versuch das auf: Der Anmeldedienst meldet die Identität als unbekannt, das gilt als gelöscht, danach werden die Daten gelöscht.

## Festlegungen bei der Freigabe am 13. Dezember 2026

| Punkt | Festlegung | Umgesetzt in |
| --- | --- | --- |
| Kontolöschung | Frist 0, kein Widerruf; Konto sofort gesperrt und Löschung unmittelbar eingeleitet; Sitzungen, Sync-Tokens und Gerätezugriffe berücksichtigt; Fehler zuverlässig erkannt und erneut verarbeitet; Backups und Aufbewahrungspflichten im Löschkonzept | Punkte 11 bis 17 |
| Datenexport | Vollständiger Export verpflichtend vor der Löschbestätigung, JSON und Vokabeln zusätzlich als CSV | Punkte 8 bis 10; die Abfrage im Löschablauf gehört zu den Einstellungen der App |
| Anmeldedienst | Abhängigkeit bei der ersten Anmeldung akzeptiert; verständlicher Abbruch, kein unvollständiges Konto, neuer Versuch möglich | Punkt 19 |
| Gerätewarnung | Warnung nach 150 Tagen in der Geräteverwaltung reicht für das MVP | Punkt 22 |

## Folgen

- Die API braucht den Secret Key von Supabase für zwei Aufrufe: prüfen, ob es einen Nutzer noch gibt, und ihn löschen. Fällt Supabase aus, scheitert nur die erste Anmeldung eines neuen Nutzers (`503`); bestehende Konten arbeiten weiter.
- Ein abgemeldetes Gerät kann bis zum Ablauf seines Sync-Tokens noch herunterladen, höchstens 15 Minuten mit der Voreinstellung. Hochladen kann es sofort nicht mehr.
- Eine versehentliche Löschung lässt sich nicht rückgängig machen. Deshalb fragt die App vorher den Export ab und lässt die Löschung ausdrücklich bestätigen.
- Offen und nicht Teil dieser Entscheidung: erneute Anmeldung vor der Löschung, Push für die Warnung an das Gerät selbst, Begrenzung der Anfragen, die Frist der Backups (ADR 0004).

## Im Code und geprüft durch

Stand 15. Dezember 2026. „Lokal und CI“ heißt: in der Arbeitsumgebung ausgeführt und grün, ohne Maven gegen PostgreSQL 16, und ebenso in der GitHub-CI mit Maven gegen PostgreSQL 17.12. „Nur CI“ heißt: lokal nur gegen nachgebildete Schnittstellen übersetzt, ausgeführt und grün erst in der GitHub-CI. Der erste CI-Lauf war am 15. Dezember 2026 für Pull Request #1 (Commit `0bcc678`) mit JDK 25.0.5 und Spring Boot 4.2.0 grün, ohne übersprungenen Test (Bestandsaufnahme, Abschnitt 17).

- `apps/api/shinka-domain`: `Accounts`, `AccountPurge`, `AccountExport`, `Devices`, `SyncTokens`, Port `IdentityProviderAdmin`; Tests `AccountsTest`, `DevicesAndTokensTest`, `DeviceGenerationTest` (lokal und CI)
- `apps/api/shinka-persistence`: `JdbcAccounts`, `JdbcDeviceRegistry`, `JdbcAccountExport`, `JdbcAccountGate`; `PostgresAccountsTest` mit zwei gleichzeitigen Verbindungen, fremden IDs, vollständiger Löschung, Reihenfolge der Wiederholungen und dem Ablauf nach 181 Tagen; `PostgresAccountDeletionTest` mit festgeschriebenen Transaktionen auf getrennten Verbindungen: Ausfall des Anmeldedienstes und Wiederholung, Fehler in PostgreSQL nach der Löschung beim Anmeldedienst, zwei Läufe zugleich, Abbruch eines Laufs, hängender Lauf, Löschanfrage während der Löschung (lokal und CI)
- `apps/api/shinka-app`: `SecurityConfig`, `CurrentAccount`, `AccountController`, `AccountDeletion`, `SyncController`, `DeviceController`, `JwksController`, `SyncTokenSigner`, `SupabaseAdmin`, `MaintenanceJobs`, `ApiErrors`; HTTP-Tests mit echtem Webserver gegen PostgreSQL (`AuthenticationTest`, `AccountApiTest` mit sofortiger Löschung, Ausfall des Anmeldedienstes und Wiederholung, `AccountDeletionRetryTest` mit dem ganzen Ablauf über HTTP und Wartungslauf samt Protokollzeilen, `SyncApiTest`, `DeviceApiTest`, `MaintenanceJobsTest`) und `OpenApiContractTest` (nur CI); `SupabaseAdminTest` (lokal und CI)
- `db/tests/v1_accounts.sql` und Prüfung 13 in `db/tests/v1_sync.sql` (lokal und CI)
- `contracts/openapi/shinka-api.yaml`: alle Endpunkte mit Antworten `401`, `403`, `404`, `409` und `503`
