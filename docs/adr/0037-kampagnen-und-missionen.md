# 0037 Schritt 9, Teil 2: Kampagnen und Missionen

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #22. Hasan hat am 25. Dezember 2026 entschieden, nach „XP in Meldungen“ mit den Kampagnen weiterzumachen. Die Punkte sind nach seiner Anweisung vom 24. Dezember 2026 entschieden, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Zusammen gelten sie als E34. Punkt 11 ergänzt die Regeln für Uploads (ADR 0005, Punkt 7) um einen Fall, den es bisher nicht gab; alle anderen Regeln bleiben.
- Grundlage: Konzept, Abschnitte „Quest-System“ (Kampagne, Mission, Quest, Schritt), „Gamification & Progression“ (Challenges und Belohnungen) und „Architektur“ (Datenmodell mit `campaigns` und `missions`); Prototyp `Quests.html` (Kampagnen über der Liste) und `QuickAdd.html` (Auswahl der Mission); ADR 0005 (Verweise und abgelehnte Operationen), ADR 0015 (Löschvermerke), ADR 0034, Punkt 1 (Wochen-Arcs folgen mit den Kampagnen)

## Kontext

Das Konzept ordnet Arbeit in vier Ebenen: Eine Kampagne ist ein langfristiges Ziel über Monate, etwa „100 kg Bankdrücken“; sie gibt eine Richtung vor und wird nicht abgehakt. Eine Mission ist ein Projekt mit Ende und Meilensteinen. Darunter liegen Quests und ihre Schritte. Aus den Kampagnen leitet das Konzept Wochen-Arcs ab, und Kampagnen schalten kosmetische Belohnungen frei.

Die Tabellen `campaigns` und `missions` und die Spalte `quests.mission_id` gibt es seit V1, samt Sync. Die App hat für sie aber weder Ansicht noch Eingabe. Der Prototyp zeigt die Kampagnen als Karten über der Liste der Quests, mit Fortschritt und einer Zeile wie „2 Missionen, 11 Quests“ oder „Bestleistung 82,5 kg“, und in der Schnellerfassung eine Auswahl der Mission.

Löscht ein Gerät eine Mission, während ein anderes ohne Netz eine Quest in ihr anlegt, lehnt der Server die Quest heute ab: Ihr Verweis zeigt ins Leere. Sie verschwände dann beim nächsten Abgleich, obwohl nur ihre Zuordnung nicht mehr stimmt.

## Entscheidung

### Reihenfolge

1. **Die Kampagnen kommen in vier Teilen, jeder mit eigener ADR:** Teil 2 bringt das Gerüst aus Kampagnen und Missionen mit Fortschritt aus den Quests. Teil 3 bringt messbare Ziele je Bereich, etwa Start und Ziel einer Übung, und damit das Kampagnenziel in der Fitness-Lens. Teil 4 bringt die Wochen-Arcs bei „Voll“, Teil 5 die kosmetischen Belohnungen. Einzelheiten der späteren Teile legt deren ADR fest.

### Kampagnen in Quests

2. **Kampagnen stehen oben im Tab Quests,** wie im Prototyp: eine Reihe Karten zum Seitwärtsblättern, über Ansicht und Filter, in Liste und Board gleich. Der Filter nach Bereich wirkt nur auf die Quests. Jede Karte zeigt das Siegel ihres Bereichs, den Titel, einen Balken für den Fortschritt und darunter Missionen und Quests, etwa „2 Missionen, 11 Quests“, ohne Mission „Noch keine Mission“. Die Karten stehen in der Reihenfolge des Anlegens, auf allen Geräten gleich. Am Ende steht die Karte „Neue Kampagne“; gibt es noch keine Kampagne, sagt sie in einem Satz, wofür Kampagnen da sind.
3. **Fortschritt:** erledigte von allen einmaligen Quests ihrer Missionen. Archivierte Quests zählen nicht, wiederkehrende auch nicht, denn sie sind nie erledigt. Die Quests einer abgeschlossenen Mission zählen als erledigt. Ohne solche Quests bleibt der Balken leer. Die Kampagne selbst wird nicht abgehakt.

### Anlegen und Bearbeiten

4. **„Neue Kampagne“** öffnet ein Sheet wie „Neue Quest“: Titel und Bereich, einer der fünf, beides Pflicht. Danach öffnet sich die neue Kampagne.
5. **Die Kampagne hat einen eigenen Screen:** Titel und Bereich ändern; der Fortschritt als Balken und Satz, etwa „3 von 11 Quests erledigt“; die Missionen, aktive zuerst nach ihrem Ende, dann ohne Ende in der Reihenfolge des Anlegens, darunter die abgeschlossenen; „Neue Mission“ mit einem Titel. „Löschen“ fragt nach und löscht die Kampagne mit ihren Missionen; die Quests bleiben und verlieren nur die Zuordnung.
6. **Die Mission hat einen eigenen Screen:** Titel ändern; die Kampagne wechseln; ein Ende als Tag, geschrieben wie ein Termin, etwa „31. Januar“; „Abschließen“ und „Wieder öffnen“; ihre Quests mit Status, Tippen öffnet die Details; „Quest hinzufügen“ öffnet die Schnellerfassung mit dieser Mission. „Löschen“ fragt nach; die Quests bleiben.

### Quests zuordnen

7. **In der Schnellerfassung** steht unter der Erkennung „Mission“ mit „Keine“ und den aktiven Missionen. Aus einer Mission heraus ist sie vorgewählt. Ohne aktive Mission fehlt die Zeile.
8. **In den Details einer Quest** stehen über dem Titel Kampagne und Mission; Tippen öffnet die Mission. Der Abschnitt „Mission“ ändert die Zuordnung, mit „Keine“ und den aktiven Missionen.

### Daten und Sync

9. **Keine Migration:** Titel und Bereich einer Kampagne, Titel, Kampagne, Status und Ende einer Mission und die Mission einer Quest gibt es seit V1, je Feld mit eigenem Stempel (E9). Missionen nutzen die Status `active` und `done`; `archived` bleibt ungenutzt.
10. **Löschen schreibt nur die gelöschten Zeilen:** Die Datenbank leert beim Löschen einer Mission die Zuordnung ihrer Quests und beim Löschen einer Kampagne die ihrer Missionen (`ON DELETE SET NULL` seit V1), und der Sync bringt das auf alle Geräte. Die App schreibt die Quests dafür nicht selbst um; so bleibt eine gleichzeitige neue Zuordnung auf einem anderen Gerät bestehen. Bis dahin zeigt sie eine Quest, deren Mission fehlt, ohne Mission.
11. **Ein verspäteter Upload verhält sich wie das Löschen selbst:** Zeigt die Mission einer Quest oder die Kampagne einer Mission beim Hochladen auf eine Zeile, die es für das Konto nicht (mehr) gibt, speichert der Server die Zeile mit `NULL` an dieser Stelle, statt sie abzulehnen. So geht keine Quest verloren, die ohne Netz in einer inzwischen gelöschten Mission entstand. Alle anderen Verweise lehnt der Server weiter ab (ADR 0005, Punkt 7; ADR 0025).
12. **Missionen ohne Kampagne** entstehen nur so. Gibt es welche, steht in der Reihe die Karte „Ohne Kampagne“; dort lassen sie sich öffnen und in eine Kampagne verschieben.

### Tests

13. **Tests:**
    - Vitest für Fortschritt, Text der Karten, Reihenfolge von Kampagnen und Missionen, Auswahl der Missionen und Missionen ohne Kampagne.
    - JUnit für die Regel aus Punkt 11 mit den Ports im Speicher und mit PostgreSQL.
    - Ein Browser-Test mit zwei Geräten gegen die echte API: anlegen, zuordnen, Fortschritt auf dem anderen Gerät, abschließen, löschen, eine Quest ohne Netz in einer Mission, die das andere Gerät löscht, und eine Mission ohne Kampagne.
    - Im Android-Ablauf: Kampagne anlegen, Mission anlegen, Quest über die Mission erfassen.
    - Eingebaute Fehler in Vitest, JUnit und im Browser.

## Folgen

- Die Ebenen aus dem Konzept sind in der App sichtbar. Teil 3 hängt Ziele an Kampagnen, Teil 4 leitet aus ihnen Wochen-Arcs ab.
- Kampagnen lassen sich nur löschen, nicht archivieren; ein Abschluss kommt mit den Zielen in Teil 3.
- Die Karten zeigen noch keine Bestleistung oder Wortzahl wie im Prototyp, sondern Missionen und Quests; das ändert Teil 3.
- Die Fitness-Lens zeigt noch kein Kampagnenziel, Explore und Home zeigen keine Kampagnen.
