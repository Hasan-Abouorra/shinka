# 0044 Schritt 12: iOS im Simulator bauen und starten

- Status: festgelegt am 26. Dezember 2026, umgesetzt in Pull Request #29. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E41. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Plattformen iOS, Android und Web und Abschnitt „Auslieferung“; ADR 0019 (iOS und Android mit SQLCipher); ADR 0035 (Widgets für iOS und Live Activities warten auf das Konto bei Apple)

## Kontext

Die App für iOS wurde nie gebaut: Hier läuft Linux, und Bauten für iOS brauchen einen Mac. Ob das native Projekt mit SQLCipher, den Benachrichtigungen und den übrigen Modulen übersetzt und startet, ist deshalb unbekannt. GitHub stellt Mac-Runner bereit, die für öffentliche Repositorys nichts kosten. Expo SDK 58 verlangt Xcode 26.4 oder neuer; der Runner `macos-26` bringt es mit. Für einen Bau im Simulator braucht es weder Konto noch Signatur.

## Entscheidung

1. **Ein CI-Job auf `macos-26`:** natives Projekt mit `expo prebuild` erzeugen, CocoaPods installieren und mit `xcodebuild` im Release für den Simulator bauen, ohne Signatur (`CODE_SIGNING_ALLOWED=NO`).
2. **SQLCipher** muss im Bau stecken (ADR 0019).
3. **Start im Simulator** (`e2e/ios/simulator.sh`): auf dem ersten iPhone der neuesten iOS-Laufzeit installieren und starten. Nach 30 Sekunden muss die App noch laufen, und ihr Protokoll darf keinen Fehler in JavaScript zeigen. Bildschirmfoto, Protokoll und bei einem Absturz die Berichte kommen ins Artefakt `ios-simulator`.
4. **Noch nicht:** Abläufe mit Maestro auf iOS, Bauten für Geräte, Widgets und Live Activities. Geräte und Erweiterungen brauchen das Konto bei Apple; Abläufe im Simulator wären ein eigener Teil.

## Folgen

- Jeder Pull Request zeigt, ob die App für iOS noch baut und startet.
- Der Job läuft neben den anderen und verlängert die CI nicht, solange er schneller ist als der Emulator-Job.
- Was die App auf iOS anders macht als auf Android, prüft dieser Teil nur bis zum Start.
