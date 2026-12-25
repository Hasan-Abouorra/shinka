# 0041 Schritt 10: Kaltstart mit Onboarding

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #26. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E38. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Abschnitt „Kaltstart“ („Das Onboarding dauert etwa eine Minute. Du wählst Interessen, Wochenrhythmus, Gamification-Intensität und Theme. Danach legt die App passende Starter-Quests an, zum Beispiel einen Push-Pull-Legs-Plan, 20 Karten pro Tag und eine erste Leseliste.“); ADR 0020 (Typerkennung), ADR 0024 (Sprache aus der Schnellerfassung), ADR 0030 (Welt, Intensität, Wochenziel)

## Kontext

Die Roadmap endet mit Schritt 9. Was das Konzept sonst beschreibt und ohne Hasans Konten geht, ist der Kaltstart: Ein neues Konto landet heute auf Home mit leeren Abschnitten. Welt, Intensität und Wochenziel stehen im Profil, Interessen kennt die App nicht. Die Schnellerfassung macht aus Sätzen wie „Bankdrücken 3x8 jeden Montag“ oder „Spanisch 20 neue Karten täglich“ schon Quests oder führt zum Formular einer Sprache.

## Entscheidung

### Einstieg

1. **Schritt 10 bringt den Kaltstart in einem Teil.**
2. **Eine Karte statt eines Zwangs:** Ein neues Konto sieht oben auf Home die Karte „Willkommen“ mit „In einer Minute einrichten“ und „Später“. Neu ist ein Konto, solange sein Profil keine Antwort zum Kaltstart hat und es keine Quest gibt; das prüft die App erst nach dem ersten Abgleich, damit ein weiteres Gerät eines Kontos sie nicht kurz zeigt. „Später“ blendet die Karte für das Konto aus. Ein Screen, der sich nach der Anmeldung vor alles schiebt, hielte jedes weitere Gerät und jeden bestehenden Ablauf der Tests auf.

### Fragen

3. **Vier Fragen, eine je Schritt,** mit „Weiter“, „Zurück“ und „Überspringen“ und einer Anzeige, wo man steht:
   - Interessen: Entwicklung, Fitness, Sprachen, Wissen, Rituale; mehrere oder keine.
   - Wochenrhythmus: aktive Tage pro Woche, 1 bis 7, vorgewählt 5.
   - Intensität: Voll, Dezent, Aus, vorgewählt Dezent, mit den Beschreibungen aus dem Profil.
   - Welt: Yoru, Asa, Sumi, vorgewählt die aktuelle.
4. **Starter-Quests:** Zum Schluss schlägt die App je gewähltem Interesse Quests vor, jede einzeln abwählbar. Sie entstehen aus festen Sätzen über die Typerkennung, wie in der Schnellerfassung:
   - Fitness: Push-Pull-Legs mit „Bankdrücken 3x8 jeden Montag“, „Rudern 3x10 jeden Mittwoch“ und „Kniebeugen 3x8 jeden Freitag“.
   - Sprachen: „<Sprache> 20 neue Karten täglich“; die Sprache tippt man selbst ein. Gibt es sie noch nicht, führt „Fertig“ zum Formular der neuen Sprache mit 20 Karten am Tag, wie die Schnellerfassung.
   - Wissen: eine Wissens-Quest „Leseliste“ mit der Forschungsfrage „Was will ich als Nächstes lesen?“.
   - Entwicklung: eine Dev-Quest „Eigenes Projekt starten“.
   - Rituale: „Meditation 10 min täglich“.
5. **Fertig** speichert Wochenziel, Intensität und Welt wie das Profil, legt die gewählten Quests an und vermerkt die Antwort `done`; eine andere Welt gilt wie im Profil ab dem nächsten Start, im Browser sofort. „Überspringen“ vermerkt `later` und ändert sonst nichts. Interessen werden nicht gespeichert; sie wählen nur die Vorschläge.

### Daten

6. **Migration V11:** `profiles.onboarding` mit `done` oder `later`, eigene Spalte mit Stempel (E9); NULL heißt noch keine Antwort. Server, Sync Streams und Export bleiben unverändert.

### Tests

7. **Tests:**
   - Vitest für die Erkennung eines neuen Kontos, die Vorschläge je Interesse und dass jeder Satz eine gültige Quest der erwarteten Lens ergibt.
   - Eine SQL-Prüfung für V11.
   - Ein Browser-Test mit zwei Geräten: Die Karte auf beiden, das Einrichten auf einem mit Interessen, vier Tagen, „Voll“ und einer Welt; Starter-Quests und Einstellungen auf dem anderen, die Karte dort weg; ein zweites Konto mit „Später“; ein Konto mit Quests sieht die Karte nie.
   - Im Android-Ablauf: Das Konto des Ablaufs hat beim Besuch von Home schon eine Quest, also keine Karte.
   - Eingebaute Fehler in Vitest, SQL und im Browser.

## Folgen

- Neue Konten bekommen in einer Minute einen gefüllten Start, ohne dass bestehende Konten oder Geräte etwas davon merken.
- Weitere Starter-Pakete sind neue Sätze, ohne Migration.
- Die Interessen könnten später Explore oder die Herausforderungen leiten; dafür müssten sie gespeichert werden, was eine eigene Entscheidung wäre.
