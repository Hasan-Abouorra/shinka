# 0038 Schritt 9, Teil 3: Ziele der Kampagnen

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #23. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E35. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Abschnitte „Quest-System“ (Kampagne als langfristiges Ziel, etwa „100 kg Bankdrücken“), „Die fünf dynamischen Lenses“ (Fitness: Kampagnenziel) und „Gamification & Progression“; Prototyp `Quests.html` (Karten mit „Bestleistung 82,5 kg“, „312 von 760 Wörtern“, „Serie seit 8 Wochen“) und `LensFitness.html` (Abschnitt „Kampagne: 100 kg Bankdrücken“ mit Start, Bestleistung und Ziel); ADR 0037 (E34), Punkt 1 und Folgen

## Kontext

Seit Teil 2 gibt es Kampagnen mit Missionen; ihr Fortschritt kommt aus den Quests der Missionen. Der Prototyp misst drei Kampagnen anders: am Gewicht einer Übung, an der Zahl gelernter Wörter und an Wochen in Serie. Die Daten dafür hat die App schon: Sätze mit Gewicht und Wiederholungen je Übung, Karten mit ihren Bewertungen und die Serie des Wochenrhythmus. ADR 0037 hat den Abschluss einer Kampagne an die Ziele gebunden.

## Entscheidung

### Ziele

1. **Eine Kampagne kann ein messbares Ziel haben, je nach Bereich:**
   - Fitness: eine Übung mit Start und Ziel, in Kilogramm oder in Wiederholungen eines Satzes. Stand ist die Bestleistung dieser Übung über alle Sätze, schwerstes Gewicht oder meiste Wiederholungen; die Übung zählt nach ihrem Namen wie „Letztes Mal“ in der Lens.
   - Sprachen: eine Sprache und eine Zahl von Wörtern. Stand sind die Einträge der Sprache, die gelernt sind, also eine Karte haben, die nicht mehr neu ist.
   - Rituale: Wochen in Serie. Stand ist die Serie des Wochenrhythmus wie auf Home.
   - Entwicklung und Wissen haben kein messbares Ziel; ihr Fortschritt bleibt der aus den Quests (E34).
2. **Fortschritt mit Ziel:** bei Fitness (Bestleistung − Start) / (Ziel − Start), sonst Stand / Ziel, jeweils zwischen 0 und 100 %. Die Karte zeigt dazu eine Zeile wie im Prototyp: „Bestleistung 82,5 kg“ (ohne Satz „Noch kein Satz, Start 60 kg“), „312 von 760 Wörtern“, „Serie seit 8 Wochen“ (ohne Serie „Noch keine Serie“). Missionen und Quests stehen weiter im Screen der Kampagne.
3. **Ziel setzen** im Screen der Kampagne, im Abschnitt „Ziel“ mit den Feldern des Bereichs, und „Ziel entfernen“. Ein Wechsel des Bereichs entfernt das Ziel. Kommt durch zwei Geräte ein Ziel zu einem Bereich, zu dem es nicht passt, gilt es nicht, bis jemand es ersetzt.

### Erreicht und Abschluss

4. **Erreicht:** Bei 100 % zeigt die Karte „Ziel erreicht“, und der Screen schlägt vor, die Kampagne abzuschließen.
5. **Abschließen und Wieder öffnen** gibt es im Screen jeder Kampagne, mit oder ohne Ziel. Abgeschlossene Kampagnen stehen in Quests hinter den aktiven, gedämpft und mit „Abgeschlossen“; ihre Missionen bleiben wählbar wie bisher, solange sie aktiv sind.

### Fitness-Lens

6. **Kampagnenziel in der Fitness-Lens:** Gehört eine Übung der Quest zum Ziel einer aktiven Fitness-Kampagne, steht unter den Übungen der Abschnitt „Kampagne: <Titel>“ mit Balken und „Start 60 kg“, „Bestleistung 82,5 kg“, „Ziel 100 kg“. Tippen öffnet die Kampagne.

### Daten

7. **Migration V9:** `campaigns.goal` als JSON, `NULL` heißt kein Ziel, und `campaigns.status` mit `active` und `done`. Das Ziel ist ein Feld mit einem Stempel (E9), damit sich Übung, Start und Ziel zweier Geräte nicht mischen. Die Datenbank prüft die Form des Ziels; die App prüft es vor dem Schreiben mit demselben Schema. Ältere App-Versionen kennen die Spalten nicht und zeigen Kampagnen wie in Teil 2.
8. **Server, Sync und Export** nehmen die Spalten ohne Änderung mit: Die Sync Streams lesen `SELECT *`, die API liest die Spalten aus der Datenbank.

### Tests

9. **Tests:**
   - Vitest für Schema, Stand und Fortschritt je Art, Zeilen der Karte, Erreicht, Ziele, die nicht zum Bereich passen, und die Zuordnung der Übungen in der Fitness-Lens.
   - Eine SQL-Prüfung für V9.
   - Ein Browser-Test mit zwei Geräten: Ziele für Fitness, Sprache und Rituale setzen, Stand auf dem anderen Gerät, ein Satz mit neuer Bestleistung bewegt den Balken in Lens und Karte, Erreicht und Abschließen, Wechsel des Bereichs.
   - Im Android-Ablauf das Kampagnenziel in der Fitness-Lens.
   - Eingebaute Fehler in Vitest, SQL und im Browser.

## Folgen

- Die Karten messen, was der Prototyp zeigt; Wochen-Arcs (Teil 4) können an Ziele anknüpfen.
- Ziele in Wiederholungen decken Übungen mit dem eigenen Körpergewicht ab.
- Meilensteine einer Sprache aus ihrem Ziel („B1 bis Juni 2027“) und Belohnungen kommen später; eine Sprache hat weiter kein eigenes Ziel-Feld.
