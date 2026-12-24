# 0029 Schritt 8, Teil 1: Progress

- Status: festgelegt am 24. Dezember 2026 für Roadmap-Schritt 8, Teil 1, umgesetzt in Pull Request #13. Hasan hat am 24. Dezember 2026 entschieden, die vier Wochen eigener Nutzung nach Schritt 7 zu überspringen und mit Version 1 weiterzumachen. Nach seiner Anweisung vom selben Tag gilt bei jeder Wahl die empfohlene Möglichkeit; die Punkte hier gelten damit als E26. Keine Entscheidung hier ändert eine freigegebene: XP und Stufen bleiben aus Ereignissen berechnet (E5, ADR 0005), der Wochenrhythmus folgt ADR 0027.
- Grundlage: Konzept, Abschnitte „Informationsarchitektur“ (Progress: Wie entwickle ich mich?), „Gamification & Progression“ (fünf Stats, Stufen, Titel, Klasse, Erfolge, Wochenrhythmus, Intensität) und „Roadmap“ (Version 1: Progress, Explore, Widgets, Live Activities, Anpassungsvorschläge); Prototyp `Progress.dc.html`; ADR 0027

## Kontext

Mit Schritt 7 ist das MVP umgesetzt. Die Roadmap sah danach vier Wochen eigene Nutzung vor, bevor Version 1 beginnt. Diese Schwelle hat Hasan übersprungen.

Zu Version 1 gehören laut Roadmap Progress, Explore, Widgets und Live Activities sowie Anpassungsvorschläge. XP und Stufen rechnet die App seit Schritt 1 aus Ereignissen; Home zeigt Stufen und die Balance der Woche. Progress braucht dieselben Ereignisse.

## Entscheidung

### Reihenfolge von Version 1

1. **Version 1 ist Roadmap-Schritt 8, in Teilen:**
   - Teil 1 Progress;
   - Teil 2 Profil mit Intensität, Welt, Benachrichtigungen und Konto;
   - Teil 3 Explore mit Challenges;
   - Teil 4 Anpassungsvorschläge mit dem Anpassungs-Log;
   - Teil 5 Widgets und Live Activities.

   Die Reihenfolge ist vorläufig, und jeder Teil bekommt seine eigene ADR. Progress kommt zuerst, weil es nur vorhandene Daten zeigt und nichts Neues speichert.

### Progress

2. **Eigener Tab „Progress“** nach Quests, mit dem Symbol aus dem Prototyp (Fünfeck im Fünfeck). Auf Tablet und Desktop steht er in der Seitenleiste.
3. **Inhalt wie im Prototyp:**
   - Statusfenster mit Name, Klasse und Titel, Gesamtstufe und Radar;
   - die fünf Stats mit Stufe, XP in der Stufe und XP dieser Woche;
   - XP pro Woche über zwölf Wochen für den gewählten Bereich, mit einem Satz zum Vergleich;
   - Erfolge und ein Satz zu den Rasttagen.

   Auf dem Smartphone steht alles in einer Spalte. Ab 880 Punkten Breite neben der Navigation gibt es zwei Spalten: links Statusfenster und Stats, rechts Verlauf, Erfolge und der Satz zu den Rasttagen.
4. **Nichts wird gespeichert.** Stufen, Klasse, Titel und Erfolge entstehen bei jedem Öffnen aus den Ereignissen und vorhandenen Zeilen (Sätze, Quellen), wie die XP (ADR 0005). Zwei Geräte zeigen so dasselbe, und es braucht weder eine Migration noch einen neuen Vertrag.
5. **Radar:** Stufen mit Anteil an der nächsten Stufe. Gestrichelt steht der Stand bis einschließlich des Tages vor 28 Tagen.
   - Der äußere Ring liegt bei der höchsten Stufe, aufgerundet, mindestens bei Stufe 4. So füllt ein neues Konto nicht den ganzen Rahmen.
   - Für Screenreader stehen beide Stände als Text im Label.
6. **Klasse aus den zwei Stats mit den meisten XP**, erst ab XP in zwei Bereichen. Bei Gleichstand gilt die Reihenfolge Development, Fitness, Languages, Knowledge, Growth. Die Namen:

   | Stats | Klasse |
   | --- | --- |
   | Development und Fitness | Runenschmied (Konzept) |
   | Development und Languages | Glyphenweber |
   | Development und Knowledge | Codexhüter |
   | Development und Growth | Baumeister |
   | Fitness und Languages | Wanderer |
   | Fitness und Knowledge | Mönch |
   | Fitness und Growth | Asket |
   | Languages und Knowledge | Chronist |
   | Languages und Growth | Pilger |
   | Knowledge und Growth | Weiser |

7. **Verlauf:** XP je ISO-Woche von Montag bis Sonntag, diese Woche bis heute.
   - Der Satz vergleicht die letzten sechs Wochen mit den sechs davor, etwa „−7 %“.
   - Den Vergleich gibt es erst, wenn das Konto alle zwölf Wochen abdeckt; vorher wären die frühen Wochen leer und der Anstieg erfunden.
   - Gab es in den sechs Wochen davor keine XP, sagt der Satz genau das statt einer Prozentzahl.
8. **Sechs Erfolge,** je einer für Development, Fitness, Languages und Knowledge, zwei für Growth:
   - „Zehn Schritte“: zehn abgehakte Schritte in Dev-Quests.
   - „Bestleistung“: der erste Satz, der den bisher besten Satz seiner Übung übertrifft. Besser heißt schwerer, bei gleichem Gewicht mehr Wiederholungen; Übungen zählen nach Namen wie in der Fitness-Lens.
   - „100 Karten“: 100 verschiedene Karten wiederholt, durch Abruf, nicht durch Wiedererkennen.
   - „Fünf Quellen“: fünf Quellen vollständig gelesen.
   - „Der Beständige“: acht Wochen in Folge das Wochenziel erreicht. Er schaltet den gleichnamigen Titel frei.
   - „Ausgeruht“: drei eingehaltene Rasttage in einem Kalendermonat. Eingehalten heißt: Der Tag ist vorbei, und an ihm gab es keinen Fortschritt.

   Ein Tippen zeigt, wofür es einen Erfolg gibt; ein zweites blendet den Satz wieder aus.
9. **Titel:** In diesem Teil gibt es nur „Der Beständige“. Weitere Titel kommen mit den Kampagnen in Explore.
10. **Intensität:** Bis das Profil sie einstellbar macht, gilt „Dezent“, der Standard aus dem Konzept: XP und Stufen sind sichtbar.
11. **Name im Statusfenster:** der Anzeigename des Profils, sonst der Teil der Anmeldung vor dem @.
12. **Gemeinsame Ereignisse:** Home und Progress lesen die Ereignisse über einen gemeinsamen Provider, wie die Quests seit ADR 0027. Ein zweiter Watcher auf dieselbe Abfrage hätte jede Änderung doppelt gelesen. Sätze und Quellen liest Progress nur, solange der Tab vorn ist, und behält dazwischen den letzten Stand.

### Prüfung

13. **Tests.**
    - Vitest prüft Stats, Radar, Verlauf und Vergleich, Klassen, Titel, alle sechs Erfolge und den Satz zu den Rasttagen.
    - Der Browser-Test `e2e/progress.mjs` prüft mit einem Smartphone und einem Desktop gegen die echten Dienste:
      - ein neues Konto auf Stufe 1, eine Spalte auf dem Smartphone und zwei auf dem Desktop;
      - zwölf Wochen Vorgeschichte, die ein drittes Gerät hochlädt: Stufen, Radar, Klasse, Titel, Verlauf mit Vergleich und alle sechs Erfolge;
      - die Auswahl eines Bereichs und eines Erfolgs, jeweils nur auf dem Gerät, auf dem getippt wurde;
      - eine auf Home abgehakte Quest, die sofort in Progress beider Geräte zählt.
    - Der Android-Ablauf öffnet Progress und wartet auf das Radar, das react-native-svg auf dem Gerät zeichnet.
    - Bestehende Tests ändern sich nicht. Home liest die Ereignisse jetzt über den gemeinsamen Provider; seine Tests laufen unverändert.

## Nicht in diesem Teil

- Intensität „Aus“ mit natürlichen Einheiten statt XP; die Einstellung kommt mit dem Profil.
- Weitere Titel, Kampagnen, Wochen-Arcs und kosmetische Belohnungen; sie kommen mit Explore.
- Das Datum, an dem ein Erfolg freigeschaltet wurde, und eine Meldung in dem Moment.
- Wochenplanung per Drag-and-drop auf dem Desktop.

## Folgen

- Erfolge aus Ereignissen bleiben, weil Ereignisse nur angehängt werden. „Bestleistung“ und „Fünf Quellen“ folgen dem Stand der Zeilen: Wird ein Satz oder eine gelesene Quelle gelöscht, kann der Erfolg wieder offen sein.
- Progress rechnet bei jeder Änderung der Ereignisse alles neu. Bei einigen Tausend Ereignissen ist das unkritisch; bei sehr vielen braucht es später Zwischenstände je Woche.
- Ändert sich eine Regel, etwa die Zahl der Karten für einen Erfolg, gilt sie sofort rückwirkend für alle Geräte mit der neuen Version.

## Im Code und geprüft durch

- `apps/app/src/progress/progress.ts` mit den Regeln, geprüft durch `apps/app/test/progress.test.ts`.
- `apps/app/src/progress/parts.tsx`, `apps/app/src/progress/radar.tsx` und `apps/app/app/(tabs)/progress.tsx`; der gemeinsame Provider in `apps/app/src/home/event-data.tsx`. Geprüft durch `e2e/progress.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
