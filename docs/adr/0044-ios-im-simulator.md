# 0044 Schritt 12: iOS im Simulator bauen und starten

- Status: festgelegt am 26. Dezember 2026, umgesetzt in Pull Request #29. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E41. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Plattformen iOS, Android und Web und Abschnitt „Auslieferung“; ADR 0019 (iOS und Android mit SQLCipher); ADR 0035 (Widgets für iOS und Live Activities warten auf das Konto bei Apple)

## Kontext

Die App für iOS wurde nie gebaut: Hier läuft Linux, und Bauten für iOS brauchen einen Mac. Ob das native Projekt mit SQLCipher, den Benachrichtigungen und den übrigen Modulen übersetzt und startet, ist deshalb unbekannt. GitHub stellt Mac-Runner bereit, die für öffentliche Repositorys nichts kosten. Expo SDK 58 verlangt Xcode 26.4 oder neuer; der Runner `macos-26` bringt es mit. Für einen Bau im Simulator braucht es kein Konto bei Apple: Xcode signiert ihn lokal, wie `expo run:ios` es tut.

## Entscheidung

1. **Ein CI-Job auf `macos-26`:** natives Projekt mit `expo prebuild` erzeugen, CocoaPods installieren und mit `xcodebuild` im Release für den Simulator bauen, lokal signiert wie bei `expo run:ios`, ohne Konto, und nur für arm64, die Architektur der Runner. Ohne Signatur fehlen der App im Simulator die Berechtigungen für den Schlüsselbund (Bestandsaufnahme, Abschnitt 45).
2. **SQLCipher und die Berechtigungen für den Schlüsselbund** (`application-identifier` oder `keychain-access-groups`) müssen im Bau stecken (ADR 0019).
3. **Start im Simulator** (`e2e/ios/simulator.sh`): Der Simulator fährt neben dem Bau hoch; danach die App auf dem ersten iPhone der neuesten iOS-Laufzeit installieren und starten. Nach 30 Sekunden muss die App noch laufen, und ihr Protokoll darf keinen Fehler in JavaScript zeigen. Bildschirmfoto, Protokoll und bei einem Absturz die Berichte kommen ins Artefakt `ios-simulator`, das Bildschirmfoto verkleinert auch in den Lauf.
4. **Noch nicht:** Abläufe mit Maestro auf iOS, Bauten für Geräte, Widgets und Live Activities. Geräte und Erweiterungen brauchen das Konto bei Apple; Abläufe im Simulator wären ein eigener Teil.

## Folgen

- Jeder Pull Request zeigt, ob die App für iOS noch baut und startet.
- Der Job läuft neben den anderen. Im ersten Lauf brauchte er knapp 44 Minuten, für beide Architekturen des Simulators, und verlängerte die CI um gut 12; deshalb baut er nur für arm64, und der Simulator fährt neben dem Bau hoch. Damit war er im dritten Lauf nach gut 31 Minuten fertig (Bestandsaufnahme, Abschnitt 45). Auf einen freien Mac-Runner kann er zusätzlich warten.
- Was die App auf iOS anders macht als auf Android, prüft dieser Teil nur bis zum Start.
