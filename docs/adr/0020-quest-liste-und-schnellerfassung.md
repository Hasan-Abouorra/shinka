# 0020 Schritt 4: Quest-Liste, Schnellerfassung und Abhaken (Teil 1), Board und Desktop (Teil 2)

- Status: festgelegt am 19. Dezember 2026 für Roadmap-Schritt 4. Teil 1 ist in Pull Request #4 umgesetzt. Die Punkte 1 bis 4 hat Hasan am 19. Dezember 2026 entschieden; die übrigen folgen dem Konzept und dem Prototyp. Am selben Tag hat Hasan dieses ADR als E17 freigegeben. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: E12 (ADR 0014), E11 (ADR 0013), E9 (ADR 0011), E16 (ADR 0019); ADR 0005 und 0008; Konzept, Abschnitte Typerkennung, Datenmodell und Roadmap; interaktiver Prototyp

## Kontext

Schritt 4 der Roadmap heißt „Quest-Liste, Board und Schnellerfassung mit Typerkennung umsetzen“. Die Typerkennung gibt es seit dem Fundament in `@shinka/lenses` (`captureQuest`). Bisher zeigte die App Quests nur in der Testansicht `/sync`. Vier Fragen hat Hasan vor dem Start entschieden; die übrigen ergeben sich aus Konzept und Prototyp.

## Entscheidung

### Von Hasan entschieden

1. **Board über einen erweiterten Status.** Das Board hat die Spalten Backlog, Aktiv, Review und Fertig.
   - `quests.status` bekommt dafür die Werte `active` und `review`. Backlog ist `open`, Fertig ist `done`; `archived` bleibt.
   - Eine Migration V2 erweitert die Prüfung der Spalte. Sie kommt mit Teil 2, zusammen mit dem Board. Bis dahin kennen Liste und Abhaken nur `open`, `done` und `archived`.
2. **Zwei Teile.**
   - Teil 1: Quest-Liste, Schnellerfassung mit Typerkennung, Details und Abhaken mit XP.
   - Teil 2: Board und Desktop-Ansicht mit Liste und Details nebeneinander, dazu die Befehlspalette über Strg+K bzw. ⌘K.
3. **Sprache als „Allgemein“.** Eine Sprach-Quest braucht eine angelegte Sprache (`languageId`, ADR 0008); Sprachen kommen mit Roadmap-Schritt 6. Bis dahin legt die App eine erkannte oder gewählte Sprach-Quest als allgemeine an. Die Schnellerfassung zeigt dazu einen Hinweis. Seit E21 (ADR 0024, Punkt 9) gilt das nur noch, wenn keine angelegte Sprache passt; die Schnellerfassung bietet dann das Formular „Sprache anlegen“ an.
4. **Aufwand für XP aus der geplanten Dauer.** Fitness nimmt `plannedDurationMinutes`, Rituale nehmen `plannedMinutes`. Ohne Angabe ist der Aufwand 0, und die Quest bringt nur die Basis. Die XP-Regel selbst bleibt, wie sie ist.

### Navigation und Konto

5. **Screens.** Die App hat zwei Tabs, Home und Quests. Darüber liegen die Schnellerfassung als Sheet (`/capture`) und die Details einer Quest (`/quest/[id]`).
   - Abgemeldet zeigt die App eine eigene Anmeldeseite (`/sign-in`) mit denselben Formularen wie die Testansicht.
   - Die Testansicht `/sync` bleibt unverändert erreichbar. Browser- und Emulator-Tests aus den Schritten 2 und 3 nutzen sie weiter.
6. **Ein Konto je App.** Der Sync-Client gehört jetzt der ganzen App statt nur der Testansicht (`AccountProvider` in `apps/app/src/account`). Das Verhalten aus ADR 0019 bleibt gleich: Abmelden, Rettungspaket bei 409 und Fortsetzen eines abgebrochenen Löschens.
7. **Profil erst bei Bedarf.** Die Zeile in `profiles` legt die App erst an, wenn sie dort etwas speichern muss, bisher nur das Vokabular aus Punkt 9.
   - Die ID ist die des Kontos, wie es `profiles_id_is_user` verlangt. Die Zeitzone ist die des Geräts.
   - „Heute“, die Gruppen der Liste und neue Termine richten sich nach der Zone des Profils. Ohne Profil gilt die Zone des Geräts.

### Schnellerfassung

8. **Was entsteht.** Aus einer Eingabe entsteht eine Quest mit Titel, Lens, Priorität, Termin, Wiederholung und der Nutzlast der Lens.
   - Tag und Uhrzeit werden mit der Zone des Profils zu den Spalten aus ADR 0014.
   - Die Nutzlast prüft die App gegen das Schema der Lens. Lehnt es eine Angabe ab, fällt die optionale Angabe weg, statt dass der Server die Quest ablehnt.
   - Sätze wie „4x8 mit 80 kg“ werden eigene Zeilen in `quest_items` (Art `set`), höchstens 20. Seit E19 (ADR 0022, Punkt 7) entsteht daraus eine Übung des Plans (Art `exercise`) mit diesen Sätzen.
   - Steht „bis“, „bis zum“, „spätestens“, „until“ oder „by“ vor einem Termin, fällt das Wort mit dem Termin aus dem Titel.
9. **Lernen aus Korrekturen.** Wählt man einen anderen Bereich, als die Typerkennung selbst gesetzt hätte, lernt sie die Wörter der Eingabe (`learnFromCorrection`).
   - Das Vokabular liegt in `profiles.settings.captureVocabulary` und gleicht sich über PowerSync mit allen Geräten ab.
   - `settings` ist ein einziges Feld. Lernen zwei Geräte ohne Netz gleichzeitig, gewinnt das spätere ganz (ADR 0011).

### Liste und Abhaken

10. **Gruppen.** Die Liste gruppiert nach Überfällig, Heute, Diese Woche (bis Sonntag), Später, Ohne Termin, Wiederkehrend und Erledigt.
    - Innerhalb einer Gruppe sortiert sie nach Tag, Uhrzeit (ganztägig zuerst), Priorität und Titel. Erledigte stehen mit der jüngsten Änderung zuerst.
    - Ein Filter zeigt alle Bereiche oder einen. Archivierte Quests zeigt die Liste nicht.
11. **Abhaken (ADR 0005).** Abhaken hängt das Ereignis `quest.completed` an. Es trägt die Quest, den Termin (`once` bei einmaligen Quests, sonst den Tag des erledigten Termins), den Wert und den Aufwand aus Punkt 4.
    - Der fachliche Schlüssel `quest.completed:{Quest}:{Termin}` sorgt dafür, dass jeder Termin einmal zählt, auch wenn zwei Geräte ihn ohne Netz abhaken.
    - Einmalige Quests sind danach erledigt. Wiederkehrende springen zum nächsten Termin nach dem erledigten, frühestens nach heute; verpasste Termine überspringt die App. Ein Termin mit Uhrzeit behält seine Uhrzeit in seiner Zone, auch über die Zeitumstellung.
    - Wieder öffnen setzt den Status zurück. Das Ereignis bleibt, und erneutes Abhaken zählt wegen des Schlüssels nicht doppelt.
12. **Wiederholungen.** Der Kern versteht von RRULE: `FREQ` mit `DAILY`, `WEEKLY`, `MONTHLY` und `YEARLY`, dazu `INTERVAL` und `BYDAY` bei wöchentlichen Regeln. Mehr erzeugt die Typerkennung nicht. Fehlt ein Tag im Monat (31. im April), entfällt der Termin. Eine Regel, die der Kern nicht versteht, zeigt die Liste als „wiederkehrend“; Abhaken meldet dann einen Fehler.
13. **Details.** In den Details lassen sich Titel, Termin (als Text wie in der Schnellerfassung), Wiederholung und Priorität ändern. Dort lässt sich eine Quest auch abhaken, archivieren und nach Rückfrage löschen. Sätze zeigen die Details nur an; abhaken lassen sie sich mit der Ansicht der Lens in Schritt 5.
14. **XP auf Home.** Home zählt die XP je Wert aus den Ereignissen, mit der Regel aus dem Kern.

### Gestaltung

15. **Schrift und Symbole.** Die App nutzt M PLUS 1 in vier Stärken (400, 500, 700, 800). Jede Stärke ist einzeln eingebunden, weil der Einstieg des Pakets alle neun zu je 1,8 MB bündeln würde.
    - Die Siegel der Lenses (築, 鍛, 語, 識, 成, 事) setzt die App in die Mincho-Schrift des Systems. Shippori Mincho B1 aus dem Prototyp wäre als Paket 76 MB groß.
    - Symbole zeichnet `react-native-svg` mit den Pfaden aus dem Prototyp.

### Prüfung

16. **Tests.** Ein Browser-Test (`e2e/quests.mjs`) prüft Teil 1 mit zwei Geräten gegen die echten Dienste. Ein dritter Emulator-Ablauf (`e2e/android/quest-erfassen-und-abhaken.yaml`) erfasst auf Android eine Quest und hakt sie ab. Danach prüft das Skript, dass die erledigte Quest und das XP-Ereignis in PostgreSQL liegen.

## Folgen

- `react-native-svg` und `expo-font` sind neue native Module. Zum Ausprobieren braucht es einen neuen Entwicklungsbau.
- Im Web lädt die App beim ersten Besuch die vier Schriftschnitte, zusammen 7,2 MB, und zeigt bis dahin nur den Hintergrund. Danach kommen sie aus dem Cache. Eine Teilmenge nur mit lateinischen Zeichen wäre viel kleiner. Für japanische Texte, spätestens mit der Sprach-Lens, braucht die App aber den vollen Zeichensatz.
- Teil 2 braucht die Migration V2 für den Status. Die App muss dann `active` und `review` in Liste, Filtern und beim Abhaken berücksichtigen.

## Im Code und geprüft durch

- `packages/core/src/recurrence.ts`, geprüft durch `packages/core/test/recurrence.test.ts`.
- `packages/lenses/src/quests.ts` (Entwurf aus der Schnellerfassung, Abhaken) und `capture/when.ts`, geprüft durch `packages/lenses/test/quests.test.ts` und `capture.test.ts`.
- `apps/app/src/account/`, `apps/app/src/quests/`, `apps/app/src/ui/` und die Routen in `apps/app/app/`, geprüft durch `apps/app/test/quests.test.ts`, `e2e/quests.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
