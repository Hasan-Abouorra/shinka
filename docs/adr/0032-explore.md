# 0032 Schritt 8, Teil 4: Explore

- Status: festgelegt am 25. Dezember 2026 für Roadmap-Schritt 8, Teil 4, umgesetzt in Pull Request #16. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E29. Keine Entscheidung hier ändert eine freigegebene: Explore liest nur, was es schon gibt, und speichert nichts.
- Grundlage: Konzept, Abschnitte „Informationsarchitektur“ (Explore: Was will ich als Nächstes lernen?) und „Gamification & Progression“ (Challenges und Belohnungen, Intensität); Prototyp `Explore.dc.html`; ADR 0025 (Wissens-Lens), ADR 0024 (Sprach-Lens), ADR 0029 (Progress), ADR 0030 (Reihenfolge)

## Kontext

Der Prototyp zeigt in Explore fünf Teile: eine Wissenskarte aus Sternen mit einem Vorschlag, wo sich zwei Interessen treffen; Lernpfade; neue Herausforderungen zum Annehmen oder Ablehnen; eine Leseliste; Sammlungen. Die Daten der App kennen keine „Themen“ als eigene Zeilen. Es gibt Quests mit Lens, Quellen, Teilfragen und Schritte, Erkenntnisse und Vokabeln mit Tags sowie Ereignisse mit Quest oder Karte.

Vorschläge und Herausforderungen brauchen Regeln, ein Annehmen und Ablehnen, das auf allen Geräten gilt, und einen Grund. Dasselbe brauchen die Anpassungsvorschläge in Teil 5.

## Entscheidung

### Reihenfolge

1. **Teil 4 bringt Explore mit Wissenskarte, Lernpfaden, Leseliste und Sammlungen, alles aus vorhandenen Daten.** Die Herausforderungen, der Vorschlag auf der Karte, Combo-Zähler und Wochen-Arcs kommen mit den Anpassungsvorschlägen in Teil 5: Alle brauchen dieselbe Grundlage aus Regel, Grund, Annehmen und Ablehnen. Teil 6 bleibt bei Widgets, Live Activities und Benachrichtigungen. Der Text zu „Voll“ im Profil sagt entsprechend, dass Combo-Zähler und Wochen-Arcs mit den Herausforderungen kommen.

### Explore

2. **Eigener Tab „Explore“** zwischen Progress und Profile, mit dem Kompass aus dem Prototyp. Auf dem Smartphone eine Spalte; ab 880 Punkten Breite steht die Karte links, Lernpfade, Leseliste und Sammlungen rechts.
3. **Nichts wird gespeichert**, keine Migration, keine Änderung am Server. Explore liest Quests, Elemente, Erkenntnisse, Vokabeln und die Ereignisse, die Home und Progress schon laden.

### Wissenskarte

4. **Ein Thema ist eine Quest mit einer Lens, die auf einen Bereich einzahlt:** Wissen, Sprache, Dev, Fitness und Rituale, auch erledigte. Allgemeine Quests sind Aufgaben und keine Themen. Eine Sprache erscheint über ihre tägliche Quest.
5. **Helligkeit und Größe eines Sterns richten sich nach den aktiven Tagen**, also den verschiedenen Tagen mit einem Ereignis des Themas. Das passt zu jeder Intensität, auch zu „Aus“, und misst, wie lange man dranbleibt. Ereignisse gehören über ihre Quest zu einem Thema; Bewertungen und Wiedererkennen einer Karte über Eintrag und Sprache zur täglichen Quest der Sprache. Fokus-Sessions zählen als aktive Tage und ergeben zusätzlich die Fokuszeit. Rasttage gehören zu keinem Thema.
6. **Die Anordnung steht fest und ist auf allen Geräten gleich:** fünf Sektoren in der Reihenfolge der Stats, im Sektor die aktivsten Themen zuerst auf festen Plätzen. Höchstens 24 Sterne; weitere Themen nennt die Karte als Zahl.
7. **Linien nur aus Daten:** Zwei Themen verbindet eine Linie, wenn sie einen Tag teilen, aus Erkenntnissen einer Wissens-Quest oder Einträgen einer Sprache, gleich in welcher Schreibweise. Erfundene Verbindungen gibt es nicht; Vorschläge für neue Themen kommen mit Teil 5.
8. **Ein Stern zeigt beim Antippen** Namen, Bereich, an wie vielen Tagen man dran war und wann zuletzt, die Fokuszeit, die Tags, die er mit anderen teilt, und „Als Nächstes“: die erste offene Teilfrage oder den ersten offenen Schritt. „Öffnen“ führt zu den Details der Quest. Ohne Auswahl ist das aktivste Thema gewählt.

### Lernpfade, Leseliste, Sammlungen

9. **Lernpfade sind offene Wissens-Quests mit Teilfragen und Dev-Quests mit Schritten:** Fortschritt als Segmente, erledigt von gesamt, und „Als Nächstes“; die zuletzt aktiven zuerst, höchstens sechs.
10. **Die Leseliste zeigt alle Quellen aller Wissens-Quests** mit Stand: „liest du“ für die zuletzt geänderte angefangene Quelle wie in der Lens, „angefangen“ mit Prozent, „noch nicht begonnen“ und „gelesen“. Gelesene stehen am Ende.
11. **Sammlungen sind Tags mit mindestens zwei Erkenntnissen oder Einträgen**, über alle Wissens-Quests und Sprachen, nach Anzahl. Aufgeklappt zeigen sie die Erkenntnisse und Wörter.
12. **Tippen auf einen Lernpfad, eine Quelle oder eine Erkenntnis öffnet die Quest**; ein Wort öffnet seine Sprache.

### Tests

13. Vitest für Themen, Zuordnung der Ereignisse, aktive Tage, Anordnung, Linien, Lernpfade, Leseliste und Sammlungen; ein Browser-Test mit zwei Geräten gegen die echte API; im Android-Ablauf der Tab Explore mit einem Stern.

## Folgen

- Explore rechnet bei jedem Öffnen aus den lokalen Daten. Bei sehr vielen Ereignissen kostet das Zeit; die Abfragen laufen nur, solange Explore vorn ist, wie bei Progress.
- Themen ohne Ereignisse, etwa eine neue Sprache ohne Bewertung, erscheinen als schwache Sterne.
- Die Karte des Prototyps zeigt Stunden. Die App kennt Zeit nur aus Fokus-Sessions und nennt deshalb aktive Tage und, wo vorhanden, die Fokuszeit.
