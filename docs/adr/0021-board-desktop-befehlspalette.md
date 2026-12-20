# 0021 Schritt 4, Teil 2: Board, Desktop-Ansicht und Befehlspalette

- Status: festgelegt am 19. Dezember 2026 für Roadmap-Schritt 4, Teil 2, umgesetzt in Pull Request #5. Die Punkte 1 bis 3 hat Hasan am 19. Dezember 2026 entschieden; die übrigen folgen dem Konzept, dem Prototyp und E17. Am 20. Dezember 2026 hat Hasan dieses ADR als E18 freigegeben. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: E17 (ADR 0020) mit den Status des Boards und der Migration V2; Konzept, Abschnitte „UX auf Mobile, Tablet und Desktop“ und Tests; Prototyp mit den Screens „Quests“, „Desktop Quests“ und „Desktop Home“

## Kontext

Teil 1 von Schritt 4 brachte Quest-Liste, Schnellerfassung, Details und Abhaken. E17 legte fest, dass das Board die Status `open` (Backlog), `active` (Aktiv), `review` (Review) und `done` (Fertig) nutzt, und dass Teil 2 Board, Desktop-Ansicht und Befehlspalette bringt. Das Konzept sieht den Desktop als Ort für Planung: Befehlspalette, Tastenkürzel und eine geteilte Ansicht mit Liste und Details.

## Entscheidung

### Von Hasan entschieden

1. **Verschieben.** Im Browser lassen sich Karten mit der Maus in eine andere Spalte ziehen. Auf allen Geräten lässt sich der Status in den Details wählen.
2. **„Fertig“ ist Abhaken.** Eine Quest nach „Fertig“ zu bringen, schreibt dasselbe Ereignis und bringt dieselben XP wie das Häkchen in der Liste. Aus „Fertig“ heraus öffnet sie wieder, in der Zielspalte. Erneutes Abhaken zählt wegen des fachlichen Schlüssels nicht doppelt.
3. **„Fertig“ zeigt sieben Tage.** Die Spalte zeigt, was in den letzten sieben Tagen erledigt wurde. Ältere erledigte Quests stehen weiter in der Liste unter „Erledigt“.

### Datenbank

4. **Migration V2.** Die Prüfung von `quests.status` erlaubt `open`, `active`, `review`, `done` und `archived`. Vorhandene Werte bleiben gültig; Daten müssen nicht umziehen.

### Board

5. **Inhalt.** Auf dem Board stehen einmalige Quests, die nicht archiviert sind. Wiederkehrende Quests bleiben wie im Prototyp nur in der Liste, weil jeder Termin abgehakt wird.
   - Innerhalb einer Spalte sortiert das Board wie die Liste nach Tag, Uhrzeit, Priorität und Titel. „Fertig“ zeigt die zuletzt geänderte zuerst.
   - Die sieben Tage zählt die App nach `updated_at` in der Zone des Profils: heute und die sechs Tage davor. Der Server setzt `updated_at` bei jeder Änderung.
6. **Darstellung.** Auf dem Smartphone wechselt oben ein Umschalter zwischen „Liste“ und „Board“; die Spalten sind 272 Pixel breit und scrollen waagerecht. Auf Tablet und Desktop teilen sich die Spalten die Breite.
7. **Ziehen.** Gezogen wird nur im Browser mit Maus oder Trackpad und ab Tablet-Breite. Auf Touch-Geräten würde Ziehen das Scrollen stören; dort gibt es die Details.
   - Ein Ziehen beginnt nach 6 Pixeln Bewegung. Ein einfacher Klick öffnet die Details.
   - Den Klick, den der Browser nach dem Loslassen auslöst, ignoriert das Board.
8. **Status in den Details.** Die Details zeigen den Status als Stufen Backlog, Aktiv, Review und Fertig, wie die Lens „Development“ im Prototyp. Wiederkehrende Quests haben stattdessen den Knopf „Erledigt“, der zum nächsten Termin schiebt. In der Liste steht „Aktiv“ oder „Review“ in der Meta-Zeile.

### Desktop und Tablet

9. **Navigation.** Unter 768 Pixeln Breite gilt das Smartphone mit Tab-Leiste unten. Von 768 bis 1023 Pixeln zeigt das Tablet eine schmale Leiste links. Ab 1024 Pixeln zeigt der Desktop eine Seitenleiste mit Labels, „Quest erstellen“, dem Tagesfortschritt und den Tastenkürzeln. Es bleibt dieselbe Navigation; nur die Leiste wechselt.
10. **Geteilte Ansicht.** Auf Tablet und Desktop steht die Liste links (380 Pixel), die Details rechts. In der Ansicht „Board“ erscheinen die Details rechts (420 Pixel), sobald eine Karte gewählt ist. Auf dem Smartphone bleiben die Details ein eigener Screen.
11. **Tagesfortschritt.** „Heute: x von y erledigt“ zählt als x die heute abgehakten Termine, jeden fachlichen Schlüssel einmal. Eine einmalige Quest, die danach wieder geöffnet wurde, zählt nicht mehr. y nimmt die offenen Quests hinzu, die heute fällig oder überfällig sind.
12. **Tastenkürzel im Browser.** J und K wählen die nächste bzw. vorige Quest in der Reihenfolge der aktuellen Ansicht. X hakt die gewählte Quest ab oder öffnet sie wieder. Escape hebt die Auswahl auf. Strg+K bzw. ⌘K öffnet überall die Befehlspalette.
    - In Eingabefeldern gilt nur Strg+K; in der Befehlspalette schließt Escape.
    - F für Fokus kommt mit den Fokus-Sessions.

### Befehlspalette

13. **Wo.** Die Befehlspalette gibt es im Browser. Auf nativen Tablets öffnet „Quest erstellen“ die Schnellerfassung.
14. **Einträge.** Mit Text steht zuerst „Als …-Quest anlegen“ mit dem erkannten Bereich. Ist die Typerkennung unsicher, folgen ihre Vorschläge; wählt man einen, lernt sie daraus wie in der Schnellerfassung.
    - Danach folgen bis zu fünf Quests, in deren Titel alle Wörter vorkommen, offene vor erledigten, archivierte nicht.
    - Am Ende stehen passende Befehle. Ohne Text zeigt die Palette die Befehle: Home, Quests als Liste, Quests als Board, Neue Quest im Formular.
    - Pfeiltasten wählen, Enter führt aus, Escape schließt. Nach dem Anlegen bleibt die Palette offen und bestätigt die neue Quest.
    - Sprach-Quests legt sie bis Schritt 6 als allgemeine an, mit Hinweis (E17).

### Prüfung

15. **Tests.** Der Browser-Test `e2e/board.mjs` prüft Teil 2 mit einem Desktop-Browser (1280 × 800) und einem Smartphone gegen die echten Dienste. Der Emulator-Ablauf für Quests öffnet zusätzlich das Board und setzt eine Quest in den Details auf Aktiv; `e2e/android/run.sh` prüft danach den Status in PostgreSQL.

## Folgen

- Alle Clients müssen `active` und `review` kennen. Verteilte ältere App-Versionen gibt es noch nicht.
- Ziehen gibt es nur mit Maus im Browser; auf Touch-Geräten ändert man den Status in den Details.
- Der Test-Rahmen kann ein Gerät als Desktop öffnen; das Video zeigt es verkleinert neben dem Smartphone.

## Im Code und geprüft durch

- `db/migrations/V2__quest_status_board.sql`, geprüft durch `db/tests/v2_board.sql`.
- `packages/lenses/src/quests.ts` (Status und Verschieben), geprüft durch `packages/lenses/test/quests.test.ts`.
- `apps/app/src/quests/board.ts`, `progress.ts` und `palette.ts`, geprüft durch `apps/app/test/board.test.ts`.
- `apps/app/src/quests/` (Board, Details, Liste, Befehlspalette, gemeinsamer Zustand), `apps/app/src/nav/side-nav.tsx`, `apps/app/src/ui/layout.ts` und `shortcuts.ts` mit den Routen in `apps/app/app/`, geprüft durch `e2e/board.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
