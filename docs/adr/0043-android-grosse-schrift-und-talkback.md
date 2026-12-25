# 0043 Schritt 11, Teil 2: Android mit großer Schrift und Namen für TalkBack

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #28. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E40. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Abschnitt „Qualität“ („Dynamische Schriftgrößen, Screenreader-Labels und die Einstellung für reduzierte Bewegung werden in jeder Lens geprüft.“); ADR 0042, Punkte 8 und 9; ADR 0019 (Test im Emulator)

## Kontext

Teil 1 prüft im Browser jeden Screen mit axe-core. Auf Android prüft bisher nichts, ob die App mit großer Schrift bedienbar bleibt und ob TalkBack für jedes anklickbare Element einen Namen hat. Hier gibt es kein Android SDK; der Emulator läuft nur in der CI, mit einem Pixel unter Android 11.

## Entscheidung

1. **Ein eigener Teil im Emulator-Job, nach dem Abmelden:** Die Schriftgröße des Systems steht auf 1,3, der größten Stufe von Android 11. Die App startet neu und meldet sich mit demselben Konto wieder an; der Abgleich bringt seine Daten zurück. So bleiben alle bisherigen Prüfungen, wie sie sind, auch die zum Abmelden.
2. **Screens:** Home, Quests, Progress, Explore und Profil, die vier Lenses, eine Kampagne und eine Mission. Das Skript öffnet sie über ihre Links und wartet, bis jeder seine Kennung zeigt.
3. **Namen für TalkBack:** Ein Skript (`e2e/android/namen-pruefen.mjs`) liest das Abbild jedes Screens aus `uiautomator dump`. Jedes anklickbare, aktive Element der App braucht eigenen Text, eine Beschreibung oder Text in einem Kind, den TalkBack vorliest. Eine Selbstprobe zu Beginn verlangt, dass das Skript ein Element ohne Namen erkennt.
4. **Fotos und Abbilder** jedes Screens liegen im Artefakt `android-e2e`. So lässt sich ansehen, wie die App mit großer Schrift aussieht.
5. **Danach** steht die Schriftgröße wieder auf 1,0.
6. **iOS** bleibt ungeprüft, bis es gebaut wird. Bewegung gibt es außer dem Ziehen im Board keine (ADR 0042, Punkt 8).

## Folgen

- Ein Screen, der mit großer Schrift nicht mehr öffnet, oder ein Knopf ohne Namen lässt den Emulator-Job scheitern.
- Ob Text abgeschnitten ist, prüft kein Skript; das zeigen nur die Fotos.
- Geprüft wird ein Gerät mit einer Bildschirmgröße.
