# 0034 Schritt 8, Teil 6: Herausforderungen und Combo-Zähler

- Status: festgelegt am 25. Dezember 2026 für Roadmap-Schritt 8, Teil 6, umgesetzt in Pull Request #18. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E31. Keine Entscheidung hier ändert eine freigegebene: Entscheidungen zu Herausforderungen stehen in der Tabelle `adaptations` aus ADR 0033, ohne neue Migration.
- Grundlage: Konzept, Abschnitte „Gamification & Progression“ (Challenges und Belohnungen, Intensität in drei Stufen) und „Lenses“ (Sprach-Lens mit Combo-Zähler); Prototyp `Explore.dc.html` (Neue Herausforderungen); ADR 0024, Folgen (Combo-Zähler bei „Voll“); ADR 0032, Punkt 1; ADR 0033

## Kontext

Laut Konzept gibt es täglich eine kleine, optionale Herausforderung; wöchentlich kommt ein Arc dazu, abgeleitet aus den Kampagnen. „Voll“ ergänzt XP-Meldungen, Combo-Zähler und Wochen-Arcs. Der Prototyp zeigt in Explore „Neue Herausforderungen“: Karten mit dem Siegel eines Bereichs, einem Namen und einem Grund, dazu „Als Quest annehmen“ und „Nicht interessiert“, beides mit Rückgängig.

Kampagnen gibt es als Tabellen seit V1, aber die App hat für sie weder Ansicht noch Eingabe. Wochen-Arcs aus Kampagnen kämen also nie zustande. Der Vorschlag auf der Karte im Prototyp verbindet zwei Interessen über ein drittes Thema (die Meiji-Restauration zwischen Japanisch und Verfassungsgeschichte); dafür braucht es Wissen über Themen, das die App nicht hat.

## Entscheidung

### Umfang

1. **Teil 6 bringt die täglichen Herausforderungen in Explore und den Combo-Zähler für „Voll“.** Wochen-Arcs folgen mit den Kampagnen nach Version 1. Der Vorschlag auf der Karte entfällt, bis es eine Quelle für Wissen über Themen gibt. Teil 7 bleibt bei Widgets, Live Activities und Benachrichtigungen.

### Herausforderungen

2. **Bis zu drei am Tag, je Bereich höchstens eine,** nach vier Vorlagen aus eigenen Daten, jeweils für das aktivste offene Thema des Bereichs (ADR 0032, Punkt 5):
   - Development: „25 Minuten Fokus auf …“, wenn heute noch keine Fokus-Session dafür lief;
   - Fitness: „Bei … einen Satz mehr als beim letzten Mal“, wenn heute noch kein Satz eingetragen ist; ohne Satz „Erstes Training: …“;
   - Languages: „5 Karten … per Hören üben“, wenn die Sprache mindestens fünf Karten hat und in den letzten 14 Tagen nichts per Hören geübt wurde;
   - Knowledge: „Eine Erkenntnis zu … festhalten“, wenn heute noch keine festgehalten wurde.

   Jede nennt ihren Grund aus den Daten, etwa „Zuletzt gestern daran gearbeitet.“ Welche drei Bereiche gelten, ergibt eine feste Reihenfolge je Tag. So zeigen alle Geräte dieselben Herausforderungen, ohne dass Vorschläge gespeichert werden.
3. **„Als Quest annehmen“** legt eine allgemeine Quest für heute mit dem Text der Herausforderung an. **„Nicht interessiert“** blendet sie aus. Beides lässt sich am selben Tag zurücknehmen; eine angenommene Quest verschwindet dabei, solange sie offen ist. Eine erledigte Herausforderung zeigt „Geschafft.“ ohne Rückgängig.
4. **Gespeichert werden nur Entscheidungen,** in der Tabelle `adaptations` mit Regeln, die mit `challenge.` beginnen (`challenge.focus`, `challenge.extra_set`, `challenge.listening`, `challenge.insight`), Ziel ist das Thema. Herausforderungen sind Vorschläge mit Grund, Annehmen und Ablehnen wie Anpassungen (ADR 0032, Punkt 1). Das Anpassungs-Log und „Warum sehe ich das?“ zeigen sie nicht; „Alle Anpassungen zurücksetzen“ lässt sie.
5. **Leitplanken:** Nach „Nicht interessiert“ kommt dieselbe Vorlage für dasselbe Thema 30 Tage nicht wieder, nach dem Annehmen 7 Tage nicht; dann rückt das nächste Thema des Bereichs nach. Bei „Anpassung durch die App: Aus“ zeigt Explore keine Herausforderungen, sondern sagt, warum: „Aus“ heißt, die App wertet nichts aus und schlägt nichts vor. Die Intensität spielt keine Rolle, denn Herausforderungen sind Vorschläge für Quests, keine Punkte.

### Combo-Zähler

6. **Bei „Voll“ zeigt die Sprach-Lens einen Combo-Zähler:** richtige Antworten in Folge in dieser Sitzung, sichtbar ab zwei. Richtig sind die Bewertungen „Schwer“, „Gut“ und „Leicht“, eine richtige Wahl und ein richtiges Paar; „Nochmal“, eine falsche Wahl oder ein falsches Paar setzt ihn auf null. Er lebt nur im Speicher der Sitzung, ohne Ereignis und ohne XP.
7. **Profil:** Der Text zu „Voll“ nennt den Combo-Zähler und dass Wochen-Arcs mit den Kampagnen kommen.

### Tests

8. Vitest für Vorlagen, Auswahl je Tag, Leitplanken, Entscheidungen und Combo; ein Browser-Test mit zwei Geräten, in der CI gegen die echte API; im Android-Ablauf der Abschnitt der Herausforderungen in Explore.

## Folgen

- Die Herausforderungen leben von Quests mit Lens; ein Konto mit nur allgemeinen Quests sieht keine.
- Weitere Vorlagen brauchen ein Update der App, wie die Regeln der Anpassungen.
- XP-Meldungen bei „Dezent“ bleiben für Hasan offen (ADR 0030, Punkt 8).
