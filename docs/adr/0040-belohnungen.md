# 0040 Schritt 9, Teil 5: Belohnungen aus Kampagnen

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #25. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E37. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Abschnitt „Gamification & Progression“ („Kampagnen schalten kosmetische Belohnungen frei, zum Beispiel ein Emblem, ein Lichtmotiv für das Theme oder einen Titel“); ADR 0029 (E26), Punkte 4, 8 und 9 (Titel „Der Beständige“, „Weitere Titel kommen mit den Kampagnen“); ADR 0030 (E27, Welten); ADR 0037 (E34), Punkt 1; ADR 0038 (E35), Punkte 4 und 5 (Abschließen)

## Kontext

Kampagnen lassen sich seit Teil 3 abschließen; der Screen schlägt das vor, sobald ihr Ziel erreicht ist. Das Konzept nennt drei kosmetische Belohnungen: Emblem, Lichtmotiv und Titel. Progress zeigt bisher einen Titel, „Der Beständige“, und rechnet alles aus vorhandenen Daten, ohne etwas zu speichern (ADR 0029, Punkt 4).

## Entscheidung

### Was freischaltet

1. **Eine abgeschlossene Kampagne schaltet frei.** Maßgeblich ist ihr Status `done`; wie bei den Erfolgen wird keine Freischaltung gespeichert. Wer eine Kampagne wieder öffnet oder löscht, verliert ihre Belohnungen wieder. Abschließen kann man jede Kampagne; der Vorschlag dazu kommt bei 100 % (ADR 0038, Punkt 4).
2. **Emblem:** Jede abgeschlossene Kampagne ergibt ein Emblem aus dem Siegel ihres Bereichs und ihrem Titel. Progress zeigt sie unter den Erfolgen im Abschnitt „Embleme“, in der Reihenfolge des Anlegens.
3. **Titel:** Die erste abgeschlossene Kampagne eines Bereichs schaltet seinen Titel frei: Entwicklung „Der Baumeister“, Fitness „Der Unermüdliche“, Sprachen „Der Vielsprachige“, Wissen „Der Gelehrte“, Rituale „Der Gefestigte“. Sie stehen neben „Der Beständige“ und folgen dessen Form.
4. **Lichtmotiv:** Dieselbe Kampagne schaltet das Licht ihres Bereichs frei: ein weicher Schein in der Farbe des Bereichs oben auf Home, in jeder Welt. Er ist nur Schmuck, für Screenreader verborgen und so schwach, dass Texte ihren Kontrast behalten.

### Auswahl

5. **Im Profil** steht der Abschnitt „Belohnungen“ mit „Titel“ und „Lichtmotiv“, jeweils als Auswahl aus den freigeschalteten:
   - Titel: „Automatisch“ (Standard) oder einer der freigeschalteten. Automatisch gilt wie bisher „Der Beständige“, sonst der erste Titel eines Bereichs in der Reihenfolge der Bereiche.
   - Lichtmotiv: „Keins“ (Standard) oder das Licht eines Bereichs.
   - Ohne Freischaltung sagt der Abschnitt, wie man sie bekommt.
6. **Gespeichert wird nur die Wahl**, in `profiles.title_key` und `profiles.light_key` (Migration V10), je eine eigene Spalte mit Stempel (E9), damit zwei Geräte verschiedene Einstellungen ändern können. Die Datenbank lässt nur bekannte Schlüssel zu. Ist eine gewählte Belohnung nicht mehr freigeschaltet, gilt der Standard, bis sie es wieder ist.
7. **Progress** zeigt den gewählten Titel im Statusfenster, bei jeder Intensität wie bisher.

### Daten

8. **Migration V10** mit den zwei Spalten; Server, Sync Streams und Export nehmen sie ohne Änderung mit.

### Tests

9. **Tests:**
   - Vitest für Embleme, freigeschaltete Titel und Lichter, die Wahl mit Rückfall auf den Standard und die Texte.
   - Eine SQL-Prüfung für V10.
   - Ein Browser-Test mit zwei Geräten: ohne Abschluss keine Belohnung; nach dem Abschluss Emblem, Titel und Licht auf beiden Geräten; Titel und Licht auf einem Gerät gewählt, auf dem anderen sichtbar; wieder geöffnet fällt die Wahl auf den Standard zurück.
   - Im Android-Ablauf der Abschnitt „Embleme“ in Progress.
   - Eingebaute Fehler in Vitest, SQL und im Browser.

## Folgen

- Alles, was das Konzept zu Kampagnen beschreibt, ist umgesetzt; Schritt 9 ist damit abgeschlossen.
- Titel sind wie „Der Beständige“ grammatisch männlich. Eine neutrale oder wählbare Form wäre eine eigene Entscheidung.
- Weitere Lichtmotive oder Embleme für Arcs kämen als neue Regel dazu, ohne Migration, solange die Schlüssel bleiben.
