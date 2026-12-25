# 0039 Schritt 9, Teil 4: Wochen-Arcs

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #24. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E36. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Abschnitt „Gamification & Progression“ („Wöchentlich kommt ein Arc dazu, der aus deinen Kampagnen abgeleitet ist“; „Voll“ ergänzt XP-Meldungen, Combo-Zähler und Wochen-Arcs); Prototyp `profile.html` (Beschreibung von „Voll“); ADR 0034 (E31, Herausforderungen in Explore), ADR 0037 (E34), Punkt 1, und ADR 0038 (E35, Ziele)

## Kontext

Seit Teil 6 von Version 1 stehen in Explore die täglichen Herausforderungen. Der Wochen-Arc ist ihr wöchentliches Gegenstück, abgeleitet aus den Kampagnen, und laut Konzept nur bei „Voll“ sichtbar. ADR 0034 hat ihn aufgeschoben, weil es noch keine Kampagnen in der App gab; seit Teil 3 haben Kampagnen messbare Ziele mit Stand aus den eigenen Daten. Der Prototyp zeigt für den Arc keine eigene Ansicht, nur die Beschreibung von „Voll“ im Profil.

## Entscheidung

### Welcher Arc

1. **Ein Arc je Woche, nur bei „Voll“.** Die Woche ist die des Wochenrhythmus, Montag bis Sonntag in lokalen Tagen. Ein Arc ist eine kleine Aufgabe für diese Woche aus einer Kampagne.
2. **Die Kampagne wechselt jede Woche reihum:** Infrage kommen die Kampagnen, die vor dem Montag dieser Woche angelegt wurden, in der Reihenfolge des Anlegens; an der Reihe ist die mit der Nummer der Woche modulo ihrer Anzahl. Ist sie abgeschlossen, folgt die nächste aktive. So zeigen alle Geräte denselben Arc, und eine neue Kampagne ändert den Arc der laufenden Woche nicht. Ohne solche Kampagne gibt es keinen Arc. Den Zeitpunkt des Anlegens liest die App aus der UUIDv7 der Kampagne, die auf dem Gerät entsteht (ADR 0005); `created_at` setzt der Server erst beim Hochladen, für eine ohne Netz angelegte Kampagne also zu spät. Nur ohne UUIDv7 gilt `created_at`.
3. **Die Aufgabe folgt dem Ziel der Kampagne:**
   - Fitness-Ziel: „An 2 Tagen <Übung> trainieren“. Es zählen die Tage dieser Woche mit mindestens einem Satz der Übung, nach ihrem Namen wie beim Ziel.
   - Sprach-Ziel: „<n> neue Wörter in <Sprache> lernen“, mit n = neue Karten am Tag der Sprache × 5. Es zählen die Einträge, deren erste Bewertung in diese Woche fällt.
   - Rituale-Ziel: „Das Wochenziel von <k> Tagen erreichen“, wie der Wochenrhythmus auf Home: aktive Tage und Rasttage dieser Woche.
   - Ohne messbares Ziel (Entwicklung, Wissen oder kein Ziel): „3 Quests aus „<Titel>“ erledigen“. Es zählen die Quests ihrer Missionen, die diese Woche abgehakt wurden, wiederkehrende mit jedem Termin.

### Darstellung

4. **In Explore** steht über „Neue Herausforderungen“ der Abschnitt „Arc der Woche“: Siegel des Bereichs, „Kampagne: <Titel>“, die Aufgabe, Stand wie „1 von 2“ mit Balken und die verbleibenden Tage bis Sonntag. Ist die Aufgabe erfüllt, steht „Geschafft“ da. Tippen öffnet die Kampagne. Ohne Arc sagt der Abschnitt, wann der erste kommt.
5. **Im Screen der Kampagne**, die den Arc trägt, steht unter dem Fortschritt dieselbe Aufgabe mit Stand.
6. **Profil:** Die Beschreibung von „Voll“ nennt den Arc der Woche statt „Wochen-Arcs kommen mit den Kampagnen.“ Bei „Dezent“ und „Aus“ gibt es keinen Arc. Die Einstellung „Anpassung durch die App“ wirkt nicht auf den Arc, weil er aus den eigenen Kampagnen kommt und keine Quest anlegt.

### Daten

7. **Nichts wird gespeichert, keine XP:** Der Arc wird wie Explore aus vorhandenen Daten berechnet. XP für einen Arc bräuchten ein neues Ereignis mit Vertrag; kosmetische Belohnungen kommen in Teil 5. Keine Migration, Server und Sync bleiben unverändert.

### Tests

8. **Tests:**
   - Vitest für die Reihenfolge reihum, abgeschlossene und neue Kampagnen, die Aufgabe und ihren Stand je Art, Grenzen der Woche und die Texte.
   - Ein Browser-Test mit zwei Geräten: Ein drittes Gerät lädt Kampagnen mit UUIDv7 aus der Vorwoche hoch; bei „Voll“ zeigen beide Geräte denselben Arc, ein Satz oder eine abgehakte Quest bewegt seinen Stand, „Geschafft“, Tippen öffnet die Kampagne, eine neue Kampagne ändert nichts, bei „Dezent“ kein Arc.
   - Im Android-Ablauf der Abschnitt „Arc der Woche“ in Explore bei „Voll“, solange es noch keine Kampagne gibt. Eine Kampagne aus der Vorwoche bräuchte ein weiteres Gerät vor dem Ablauf und verschöbe die Karten der Kampagnen, die der Ablauf danach antippt.
   - Eingebaute Fehler in Vitest und im Browser.

## Folgen

- „Voll“ zeigt alles, was das Konzept dieser Stufe zuschreibt.
- Belohnungen aus Teil 5 können an geschaffte Arcs und erreichte Ziele anknüpfen.
- Ein Arc kann nicht übersprungen oder getauscht werden; wer ihn nicht will, wählt „Dezent“.
