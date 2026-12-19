# 0019 Schritt 3, Teil 2: Abmelden nach ADR 0012, iOS und Android mit SQLCipher, Anmeldung per E-Mail-Code

- Status: festgelegt am 19. Dezember 2026 in Roadmap-Schritt 3, Teil 2, umgesetzt in Pull Request #3. Hasan hat Teil 2 am 19. Dezember 2026 freigegeben und die Entscheidungen innerhalb des Konzepts Claude überlassen; am selben Tag hat er dieses ADR als E16 freigegeben. Keine Entscheidung hier ändert eine freigegebene; die Umsetzung von SQLCipher folgt einem neuen Paketnamen (Punkt 9).
- Grundlage: E2, E7, E10, E13, E15; ADR 0012, 0015, 0017 und 0018

## Kontext

ADR 0018 hat Schritt 3 geteilt. Teil 1 brachte die Synchronisierung im Web. Teil 2 bringt laut E15 vier Dinge:

- das vollständige Abmelden nach ADR 0012;
- iOS und Android mit verschlüsselter Datenbank;
- die Anmeldung über Supabase;
- die Vorbereitung für den Betrieb in der Cloud.

Quest-Liste und Board gehören laut Roadmap zu Schritt 4. Bis dahin bleibt die Testansicht `/sync` die einzige Ansicht mit Daten.

## Entscheidung

### Abmelden, Kontowechsel und abgemeldetes Gerät (ADR 0012)

1. **Löschen über Adapter.** Jeder Eintrag in `LOCAL_DATA` hat je Plattform einen Adapter: `createWebLocalData` und `createNativeLocalData` in `@shinka/sync`. Gelöscht wird in der Reihenfolge von `LOCAL_DATA`, der Schlüssel vor der Datenbank. Scheitert ein Eintrag, geht es mit den übrigen weiter.
2. **Vermerk und Fortsetzen.** Vor dem Löschen entsteht der Vermerk `shinka.wipe-pending`. Er verschwindet erst, wenn alles weg ist. Beim nächsten Start setzt die App ein abgebrochenes Löschen fort, bevor sie etwas öffnet.
3. **Neuladen im Web.** Im Browser halten die Worker von PowerSync die Datenbank im IndexedDB offen, solange die Seite läuft. Bleibt beim Abmelden deshalb etwas zurück, lädt die App die Seite neu, und das Fortsetzen beim Start löscht den Rest. Den Hinweis für die Anmeldung trägt sie dabei im sessionStorage, nur bis zur Anzeige.
4. **Vor dem Abmelden.** Wartet noch etwas auf den Upload, bietet die App an, es hochzuladen (nur mit Netz) oder als Datei zu sichern. Verwerfen geht nur über einen eigenen, so beschrifteten Knopf.
   - Danach meldet sich das Gerät beim Server ab (`POST /v1/devices/{id}/sign-out`).
   - Danach endet die Sitzung beim Anmeldedienst.
   - Ohne Netz entfallen beide; das Gerät läuft beim Server nach 180 Tagen ab.
5. **Abmeldung durch den Server (409).** Die App liest die Upload-Queue und sichert sie im Rettungspaket. Erst danach löscht sie alles andere, samt Geräte-ID und Sitzung. Ein noch nicht entschiedenes älteres Paket desselben Kontos bleibt erhalten; die neuen Änderungen kommen dazu.
6. **Rettungspaket nur für das eigene Konto.** Nach der nächsten Anmeldung desselben Kontos und dem ersten Abgleich bietet die App das Paket an: übernehmen, als Datei sichern oder verwerfen. Meldet sich ein anderes Konto an, verschwindet das Paket ungezeigt (ADR 0012, Punkt 5): Ein vom Server abgemeldetes Gerät kann verloren gegangen sein.
7. **Übernehmen.** Gerettete Änderungen gehen als neue Änderungen mit frischen Feldstempeln durch den normalen Schreiber. Neue Zeilen behalten ihre ID, damit Verweise gültig bleiben. Was es nicht mehr gibt, wird übersprungen und gezählt.
8. **Format.** Sicherungsdatei und Rettungspaket haben dasselbe Format `shinka-unsent-changes`, Version 1. Darin stehen Konto, Gerät, Zeitpunkt und die Änderungen in der Form eines Uploads.

### iOS und Android

9. **SQLCipher über op-sqlite.** Die lokale Datenbank öffnet `@powersync/react-native` 2.4.4 mit `@op-engineering/op-sqlite` 18.2.5.
   - SQLCipher schaltet `"op-sqlite": { "sqlcipher": true }` ein: in `apps/app/package.json` für Android, im `package.json` der Wurzel für iOS.
   - ADR 0012 nennt noch `@powersync/op-sqlite`. Inzwischen bringt das React-Native-SDK op-sqlite selbst mit und verlangt eine Version unter 19 als Peer-Abhängigkeit. Die Entscheidung für SQLCipher bleibt unverändert.
10. **Schlüssel.** Der Schlüssel besteht aus 32 Zufallsbytes als Hex-Text, beim ersten Öffnen erzeugt.
    - Er liegt im Schlüsselbund bzw. Keystore mit `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: nur auf diesem Gerät, nicht in Backups, ab dem ersten Entsperren lesbar. Damit kann die App später auch im Hintergrund abgleichen.
    - Beim Abmelden geht der Schlüssel als Erstes.
11. **Dateien und kleine Werte.** Die Datenbankdateien liegen in einem eigenen Unterverzeichnis `shinka` des Standardorts von op-sqlite (iOS: Library, Android: databases), damit das Abmelden sie vollständig findet.
    - Kleine Werte wie Geräte-ID und Sitzung liegen im Schlüsselbund bzw. Keystore.
    - Größere Werte liegen verschlüsselt in einer Datei, mit AES-GCM und je eigenem Schlüssel im Keystore: das Rettungspaket und die Sitzung beim Anmeldedienst.
12. **Kennung und Sicherungen.** Die App heißt auf beiden Plattformen `app.shinka`. Android-Sicherungen sind ausgeschaltet (`allowBackup: false`), weil der Schlüssel das Gerät nie verlässt.
13. **Prüfung auf dem Gerät.** Die Testansicht zeigt, ob die Datenbank verschlüsselt ist. Dafür fragt sie `PRAGMA cipher_version` ab und prüft, dass die Datei nicht mit dem Kopf einer gewöhnlichen SQLite-Datei beginnt.
14. **Testbauten.** Nur mit `SHINKA_TEST_BUILD=1` erlaubt `app.config.ts` der Android-App unverschlüsselten Verkehr. Der Emulator in der CI erreicht die Dienste über `http://10.0.2.2`. Bauten für die Stores bekommen das nie.
15. **Natives Projekt.** Die Ordner `android/` und `ios/` entstehen mit `expo prebuild` und stehen nicht im Repository. Expo Go reicht wegen der nativen Module nicht mehr; zum Ausprobieren braucht es einen eigenen Entwicklungsbau.

### Anmeldung (E2, E7)

16. **E-Mail-Code zuerst.** Die App meldet sich ohne Passwort mit einem Code per E-Mail an. Sie nutzt dafür `@supabase/auth-js` 2.120.1, nicht das ganze `supabase-js`, weil sie nur die Anmeldung braucht.
    - Apple und Google folgen, sobald es die Entwicklerkonten und ihre Schlüssel gibt.
    - Die Fehler des Anmeldedienstes zeigt die App auf Deutsch.
17. **Sitzungen.** Die Sitzung beim Anmeldedienst liegt unter `shinka.auth-provider` und gehört zum Eintrag `auth-session`.
    - Das Zugangstoken für die eigene API holt die App bei jedem Aufruf aus dem Client, der es bei Bedarf erneuert.
    - Beim Abmelden endet die Sitzung auch beim Anmeldedienst (`scope: local`); andere Geräte desselben Kontos bleiben angemeldet.
18. **Test-Anmeldedienst.** Für Entwicklung und CI bleibt der Test-Anmeldedienst (ADR 0018). Er bildet für die Tests auch die Endpunkte von Supabase Auth für den E-Mail-Code nach. Welche Anmeldung die App zeigt, steuert die Konfiguration: `EXPO_PUBLIC_SUPABASE_URL` und `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` für Supabase, die Adresse des Test-Anmeldedienstes nur in Entwicklung und CI.

### Prüfung in der CI

19. **Android in der CI.** Ein Job baut die Android-App für den Emulator (x86_64) und prüft, dass SQLCipher eingebaut ist. Ein weiterer Job startet die echten Dienste, einen Emulator mit Android 11 (`e2e/android/emulator.sh`) und darin die App. Mit Maestro meldet sie sich an, legt eine Quest an und lädt sie hoch. Von außen prüft der Job:
    - Die Datei ist nicht als SQLite lesbar.
    - Die Quest liegt in PostgreSQL.
    - Eine Quest eines zweiten Geräts erscheint auf dem Android-Gerät.
    - Nach dem Abmelden liegen weder Datenbankdatei noch Werte der App auf dem Gerät.
20. **iOS nicht in der CI.** iOS baut die CI nicht, weil Läufe auf macOS ein Vielfaches der Minuten kosten. Bis zu einem eigenen Lauf ist iOS nur über die gemeinsame Typprüfung abgesichert.
21. **Browser-Tests.** Drei Browser-Tests laufen in der CI gegen die echte API: zwei Geräte, Abmelden mit Rettungspaket und die Anmeldung per E-Mail-Code. Jeder prüft am Ende, dass kein eingetippter Text in den Browser-Konsolen steht (ADR 0012, Punkt 6).

## Offen für den Betrieb

- Das Supabase-Projekt und PowerSync Cloud in der EU brauchen Hasans Konten. Die Schritte stehen in `docs/betrieb/cloud-einrichtung.md`.
- Wo PostgreSQL und die API im Betrieb laufen, ist noch nicht entschieden (E4 verlangt nur die EU). Das gehört zum Schritt, der die API bereitstellt.
- Eine Prüfung gegen einen echten Supabase-Auth-Server folgt, sobald das Projekt besteht.

## Folgen

- Zum Ausprobieren auf dem Telefon braucht es einen eigenen Entwicklungsbau statt Expo Go.
- Jeder neue Ort, an dem die App etwas ablegt, braucht einen Eintrag in `LOCAL_DATA` und einen Adapter je Plattform. Fehlt er, schlagen die Tests der Adapter an.
- Die Android-Jobs verlängern jeden CI-Lauf um eine Viertel- bis halbe Stunde.

## Im Code und geprüft durch

- `packages/sync/src/local-data.ts`, `account.ts`, `changes.ts`, `web-local-data.ts`, `native-local-data.ts`, geprüft durch die Vitest-Tests in `packages/sync/test`.
- `apps/app/src/sync/` mit den Dateien je Plattform (`.web.ts` für den Browser) und `apps/app/src/auth/`, geprüft durch `apps/app/test` sowie die Browser- und Emulator-Tests.
- `e2e/sign-out.mjs`, `e2e/email-sign-in.mjs`, `e2e/android/` und die CI-Jobs `e2e`, `android` und `android-e2e`.
