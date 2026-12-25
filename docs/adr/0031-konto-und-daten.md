# 0031 Schritt 8, Teil 3: Konto und Daten

- Status: festgelegt am 25. Dezember 2026 für Roadmap-Schritt 8, Teil 3, umgesetzt in Pull Request #15. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E28. Keine Entscheidung hier ändert eine freigegebene: Geräte, Export und Kontolöschung folgen ADR 0017 (E14), das Löschen der lokalen Daten ADR 0012.
- Grundlage: ADR 0017, Punkte 5 bis 14 (Geräte, Export, Kontolöschung); ADR 0012 (lokale Daten); ADR 0030, Punkt 1 (Reihenfolge); Prototyp `Profile.dc.html`, Abschnitt „Daten und Sync“

## Kontext

Die API kann seit Schritt 2 alles, was dieser Teil braucht: eigene Geräte auflisten und entfernen, alle Daten als JSON und Vokabeln als CSV exportieren, das Konto löschen (ADR 0017). Die App nutzte davon bisher nur das Abmelden des eigenen Geräts. Die Tabelle `devices` mit der Plattform eines Geräts gibt es seit V1; die App schrieb sie bisher nicht, und die Antwort der API auf `GET /v1/devices` nennt keine Plattform.

## Entscheidung

### Ort

1. **Alles steht im Profil**, unter dem Wochenziel: neu „Daten und Sync“ mit dem Stand des Abgleichs und dem Export, neu „Geräte“, und im Abschnitt „Konto“ unter dem Abmelden „Konto löschen“. Kein eigener Screen: Der Prototyp zeigt den Abgleich im Profil, und jeder Abschnitt ist kurz.

### Stand des Abgleichs

2. **Aus dem Zustand von PowerSync, nichts wird gespeichert:** verbunden oder ohne Verbindung; wann zuletzt abgeglichen („gerade eben“, „vor 5 Minuten“, „vor 3 Stunden“, ältere mit Datum und Uhrzeit); wie viele Änderungen auf den Upload warten. Der Satz aus dem Prototyp, nur Wochenaggregate würden abgeglichen, entfällt: Die App gleicht alle Daten ab (ADR 0018).

### Geräte

3. **Die Liste kommt von der API, die Plattform aus `devices`.** Jedes Gerät legt nach dem Öffnen seiner Datenbank einmal seine Zeile an: die Geräte-ID als ID, dazu `ios`, `android` oder `web`. `push_token` bleibt leer bis zu den Benachrichtigungen in Teil 6. Ein Gerät ohne Zeile, etwa eines, das seit diesem Teil nicht gestartet ist, heißt „Weiteres Gerät“.
4. **Sichtbar sind aktive und bald ablaufende Geräte**, dieses zuerst und als „dieses Gerät“ markiert, die übrigen nach letztem Kontakt („zuletzt heute“, „zuletzt gestern“, „zuletzt vor 3 Tagen“). Ein bald ablaufendes Gerät nennt den Tag, an dem es abläuft (ADR 0017, Punkt 7). Abgemeldete Geräte erscheinen nur als Anzahl: Nach jedem Abmelden bekommt ein Gerät eine neue ID (ADR 0012), die Liste wüchse sonst mit jedem Abmelden. Die Liste lädt jedes Mal neu, wenn das Profil in den Vordergrund kommt.
5. **Andere Geräte lassen sich mit Rückfrage entfernen** (`DELETE /v1/devices/{id}`). Das entfernte Gerät löscht beim nächsten Kontakt seine Daten und sichert vorher, was es noch nicht hochgeladen hat (ADR 0012). Dieses Gerät meldet sich über „Abmelden“ ab, nicht über die Liste.

### Export

6. **„Alle Daten als JSON“ und „Vokabeln als CSV“ laden vom Server** (ADR 0017, Punkte 8 und 9), im Browser als Download, auf iOS und Android über das Teilen-Menü wie das Rettungspaket. Den Dateinamen setzt die App mit dem lokalen Tag, `shinka-export-<Tag>.json` und `shinka-vokabeln-<Tag>.csv`: Den Namen aus der Antwort darf der Browser nicht lesen, weil die API keine Kopfzeilen für andere Herkünfte freigibt. Die CSV-Datei beginnt wie beim Server mit der Byte-Reihenfolge-Marke, damit Tabellenprogramme Umlaute richtig lesen.
7. **Der Export enthält, was beim Server ist.** Warten Änderungen auf den Upload, nennt die App ihre Zahl und bietet „Erst hochladen“ an. Ohne Verbindung gibt es keinen Export.

### Konto löschen

8. **Zwei Schritte** (ADR 0017, Punkt 10): zuerst das verpflichtende Angebot, alle Daten als JSON und die Vokabeln als CSV zu sichern, mit „Ohne Sicherung weiter“, nach einer Sicherung „Weiter“; dann die Bestätigung. Erst wenn „löschen“ im Feld steht, in jeder Schreibweise und auch als „loeschen“, lässt sich „Konto endgültig löschen“ tippen. „Abbrechen“ geht in beiden Schritten.
9. **Danach löscht die App alle lokalen Daten wie beim Abmelden** (ADR 0012), aber ohne Abmeldung beim Server: Die Löschung hat dort schon alle Geräte abgemeldet. Das gilt für `deleted`, für `deletion_requested` und für `404`. Die Anmeldung zeigt danach „Dein Konto und alle Daten sind gelöscht.“, bei `deletion_requested` „Dein Konto ist gesperrt. Die Löschung schließt der Server ab.“ Ohne Verbindung oder bei einem Fehler bleibt alles, wie es ist, mit einer Meldung.
10. **Andere Geräte erfahren es beim nächsten Kontakt** und löschen ihre Daten wie bisher (ADR 0017).

### Tests

11. Vitest für die neuen Aufrufe der API im Client, für die Texte, die Liste der Geräte, die Dateinamen und die Bestätigung. Ein Browser-Test mit zwei Geräten gegen die echte API (`e2e/account-data.mjs`): Stand des Abgleichs mit einer Änderung ohne Netz, beide Geräte mit Plattform, Export als JSON und CSV mit Inhalt, ein Gerät entfernen, Konto löschen samt Abmeldung des anderen Geräts. Im Android-Ablauf „Daten und Sync“ mit „Android · dieses Gerät“.
12. **Die Hilfsfunktion `signIn` der Browser-Tests wartet nach der Anmeldung, bis nichts mehr auf den Upload wartet.** Sonst zählte ein Test, der gleich danach das Netz trennt, die Zeile in `devices` als eigene Änderung mit.

## Folgen

- Jedes Gerät schreibt nach der Anmeldung eine Zeile in `devices`; der Export enthält sie.
- Zeilen abgemeldeter Geräte bleiben in `devices`, bis das Konto gelöscht wird.
- Zwei Browser heißen in der Liste beide „Browser“; der letzte Kontakt unterscheidet sie.
- Offen, wie in ADR 0017: erneute Anmeldung vor der Löschung, Push für ein bald ablaufendes Gerät (Teil 6).

## Im Code und geprüft durch

| Punkt | Code | Prüfung |
| --- | --- | --- |
| 2, 4, 6 bis 8 | `apps/app/src/profile/account-data.ts`, `apps/app/src/profile/account-sections.tsx` | `apps/app/test/account-data.test.ts`, `e2e/account-data.mjs` |
| 3 | `SyncClient.registerDevice`, Aufruf im `AccountProvider` | `e2e/account-data.mjs`, Schritt 1, beim Server |
| 5 bis 7 | `ApiClient.listDevices`, `removeDevice`, `exportAccount`, `exportVocabulary` | `packages/sync/test/api.test.ts`, `e2e/account-data.mjs` |
| 9 | `ApiClient.deleteAccount`, `SyncClient.wipeAfterDeletion`, `AccountProvider.deleted` | `packages/sync/test/api.test.ts`, `e2e/account-data.mjs`, Schritte 6 und 7 |
| 12 | `e2e/harness.mjs` | alle Browser-Tests mit der Sync-Testansicht |
