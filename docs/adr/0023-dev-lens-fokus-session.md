# 0023 Schritt 5, Teil 2: Dev-Lens und Fokus-Session

- Status: festgelegt am 20. Dezember 2026 für Roadmap-Schritt 5, Teil 2, umgesetzt in Pull Request #7. Die Punkte 1 bis 3 hat Hasan am 20. Dezember 2026 entschieden; die übrigen folgen dem Konzept, dem Prototyp und E17 bis E19. Punkt 12 ergänzt E19 (ADR 0022, Punkt 15) für Dev-Quests, Punkt 13 setzt ADR 0013, Punkt 3, für Rituale um; sonst ändert keine Entscheidung hier eine freigegebene. Am 21. Dezember 2026 hat Hasan dieses ADR als E20 freigegeben.
- Grundlage: Konzept, Lens-Tabelle (Dev), Abschnitte „UX auf Mobile, Tablet und Desktop“, Datenmodell und Gamification; Prototyp mit der Lens „Dev“; E5 (ADR 0005), E6 (ADR 0006), ADR 0013, E17 bis E19 (ADR 0020 bis 0022)

## Kontext

Roadmap-Schritt 5 heißt „Dev- und Fitness-Lens bauen, einschließlich Pausentimer ohne Netz.“ Teil 1 brachte die Fitness-Lens (E19). Bis hier zeigten die Details einer Dev-Quest ihre Schritte nur als Liste, abhaken ließen sie sich nicht.

Das Konzept beschreibt die Dev-Lens als „Kontrollraum“: ein dichtes Board mit Statuspipeline und Meta-Spalte für Branch, PR und Umgebung. Man hakt Schritte ab, meldet Bugs und startet Fokus-Sessions. Eingaben sind Story Points, Branch und Bugs mit Titel, Schwere und Reproduktionsschritten. Als Fortschritt nennt es die Pipeline-Stufe, erledigte Story Points und eine Aktivitäts-Heatmap. Auf dem Smartphone werden die Spalten zu Tabs; auf dem Desktop startet F eine Fokus-Session.

Schemas und Ereignisse dafür gibt es seit E5: die Nutzlast `quest.dev.v1`, die Elemente `item.step.v1` und `item.bug.v1`, das Ereignis `dev.step_completed` mit dem Schlüssel `dev.step_completed:{itemId}` und `focus.session_completed` ohne XP.

## Entscheidung

### Von Hasan entschieden

1. **Story Points pro Quest.** Die Story Points stehen an der Quest; ihre Schritte zeigen „x von y Schritten“. „Erledigte Story Points“ sind die Punkte der Dev-Quests, die in dieser Woche abgeschlossen wurden.
2. **Fokus-Session für alle Quests.** Die Fokus-Aktion gehört zu den gemeinsamen Teilen der Details; in der Dev-Lens steht sie oben, sonst weiter unten. Es gibt 25 oder 50 Minuten mit Pause, auf dem Desktop auch per Taste F. Früh beendet zählen die gelaufenen Minuten. XP gibt es dafür nicht, wie im Konzept.
3. **Wiederkehrende Dev-Quests.** Ist ein Termin erledigt, beginnen die Schritte wieder offen, wie bei Ritualen. Jeder Schritt bringt seine 20 DEV nur beim ersten Haken. E5 bleibt unverändert.

### Datenmodell

4. **Keine neuen Schemas.** Die Lens nutzt die Schemas und Ereignisse aus E5. Kern, Server-Code und Datenbankschema bleiben unverändert.
5. **Ereignisse.**
   - `dev.step_completed` entsteht beim ersten Haken eines Schritts und trägt Quest und Schritt. Ob ein Schritt seine XP schon hatte, entscheidet die lokale Datenbank im Moment des Tippens über den Schlüssel `dev.step_completed:{itemId}`. Haken zurücknehmen oder erneut setzen schreibt kein Ereignis.
   - `focus.session_completed` trägt Quest und Minuten (1 bis 600) und hat keinen Schlüssel: Zwei Sessions sind zwei Ereignisse.
   - Bugs bringen keine XP; das Konzept nennt keine. Der Prototyp zeigte 30 XP, das gilt nicht.

### Lens

6. **Aufbau.** Oben stehen wie bisher Titel und die Statuspipeline Backlog, Aktiv, Review, Fertig; „Fertig“ hakt ab (E18). Darunter folgen die Fokus-Aktion, Branch, PR, Umgebung und Story Points als Chips und eine Karte mit „x von y Schritten“ und den Story Points der Woche. Darunter liegen Schritte, Bugs und Aktivität.
   - Ist die Lens mindestens 600 Pixel breit, stehen Schritte und Bugs nebeneinander und die Aktivität darunter, sonst sind es drei Tabs. Auf dem Desktop in der geteilten Ansicht der Liste sind es Spalten, im Board (Details 420 Pixel breit) und auf dem Smartphone Tabs.
   - Branch, PR und Umgebung stehen als Chips über den Spalten statt in einer eigenen Spalte, weil die Details auf dem Desktop nur rund 600 Pixel breit sind.
   - Die gemeinsamen Teile Termin, Priorität und Aufräumen bleiben darunter.
7. **Schritte und Bugs.**
   - Schritte lassen sich anlegen, abhaken, wieder öffnen und entfernen. Die Rückmeldung lautet „+20 XP Development“ nur, wenn XP dazukamen, sonst „Schritt erledigt; seine XP gab es schon.“ Seit E33 (ADR 0036) nennt sie XP nur bei „Voll“ oder mit „XP in Meldungen“; sonst lautet sie „Schritt erledigt.“
   - Ein Bug braucht einen Titel in einer Zeile; dazu kommen die Schwere P1, P2 oder P3 (vorgewählt P2) und optional Schritte zum Nachstellen bis 4.000 Zeichen. Bugs lassen sich als behoben markieren, wieder öffnen und entfernen.
   - Offene Bugs stehen vor behobenen, P1 vor P3, neuere vor älteren. Der Tab zeigt die Zahl der offenen Bugs.
8. **Aktivität.** Eine Heatmap über die letzten 16 Wochen zeigt je Tag die DEV-Aktivität des Kontos über alle Dev-Quests: abgehakte Schritte, abgehakte Dev-Quests und Fokus-Sessions an Dev-Quests. Dasselbe Ereignis zählt einmal. Die Stufen sind 1 bis 2, 3 bis 4, 5 bis 6 und ab 7 Aktivitäten; künftige Tage bleiben leer. Eine Anbindung an GitHub gibt es nicht.
9. **Story Points der Woche.** Gezählt werden die abgehakten Dev-Quests von Montag bis Sonntag der laufenden Woche, mit den Story Points, die sie jetzt haben. Jeder erledigte Termin einer wiederkehrenden Quest zählt; dieselbe Quest erneut abzuhaken zählt nicht doppelt.
10. **Branch, PR, Umgebung und Story Points.** „Bearbeiten“ öffnet ein Formular. Der Branch ist eine Zeile bis 200 Zeichen, der PR-Link eine Adresse mit `https://` bis 500 Zeichen. Die Umgebung ist Lokal, Vorschau oder Produktion, die Story Points eine ganze Zahl von 0 bis 100. Ein leeres Feld entfernt die Angabe; Fehlertexte sagen, was zu ändern ist. Der PR-Chip zeigt „PR #n“ und öffnet den Link. Die Schnellerfassung übernimmt weiter Branch und PR-Link aus dem Text (E17).
11. **Fokus-Session.**
    - Es gibt eine Session für die ganze App; läuft sie bei einer anderen Quest, sagt die Fokus-Aktion das, statt eine zweite zu starten. Sie läuft weiter, wenn man die Quest verlässt.
    - Wie die Satzpause speichert sie ihr Ende als Zeitpunkt, pausiert die Restzeit. Sie stimmt deshalb auch nach Sperren und Entsperren, ohne Netz.
    - „Beenden“ hält die gelaufenen ganzen Minuten fest, Pausen nicht mitgerechnet; unter einer Minute hält sie nichts fest. Läuft die Zeit ab, vibriert das Telefon, sofern die App läuft, und die ganze Dauer wird mit dem Endzeitpunkt festgehalten. Kehrt die App aus dem Hintergrund zurück, gilt eine abgelaufene Session sofort als abgeschlossen.
    - Unter der Aktion steht „Heute im Fokus: N Min.“ für die Quest.
    - Auf dem Desktop startet F 25 Minuten für die gewählte Quest; Seitenleiste und Kopf der Quests nennen die Taste.
12. **Liste und Board.** Bei Dev-Quests zeigt die Meta-Zeile „x von y Schritten · n offene Bugs“; ohne Schritte und ohne offene Bugs fehlt die Angabe. Das ergänzt E19, Punkt 15, nach dem andere Quests erledigte Elemente zählen. Die Meta-Zeile der Liste darf zweizeilig werden, damit das auf dem Smartphone ganz zu sehen ist. Seit E21 (ADR 0024, Punkt 14) zeigen Sprach-Quests dort ihr Tagespensum, seit E22 (ADR 0025, Punkt 14) Wissens-Quests ihre Teilfragen und den Lesefortschritt.
13. **Rituale.** Das Zurücksetzen der Schritte gilt für wiederkehrende Dev- und Ritual-Quests. Für Rituale verlangt das ADR 0013, Punkt 3, schon; umgesetzt war es bisher nicht. Andere Lenses bleiben, wie sie sind.

### Prüfung

14. **Tests.**
    - Vitest prüft Schritt-Ereignis, Heatmap, Stufen und Story Points der Woche in `packages/lenses`. In der App prüft es Fokus-Rechnung, Formular, Beschriftungen, Reihenfolge der Bugs, das Schreiben beim Abhaken und das Zurücksetzen bei wiederkehrenden Quests.
    - Der Browser-Test `e2e/dev.mjs` prüft die Lens mit einem Smartphone ohne Netz und einem Desktop gegen die echten Dienste.
    - Der Emulator-Ablauf legt eine Dev-Quest an, hakt einen Schritt ab, meldet einen Bug und startet eine kurze Fokus-Session. `e2e/android/run.sh` prüft danach Schritt, Ereignis und Bug in PostgreSQL und dass keine Fokus-Session festgehalten wurde.

## Nicht in diesem Teil

- Anbindung an GitHub oder GitLab, etwa Status von PR und CI oder Commits
- Fokus-Timer auf dem Sperrbildschirm, als Live Activity oder als Mitteilung; Pomodoro-Zyklen mit Pausen
- Personalisierung aus Fokus-Sessions, die das Konzept vorsieht
- Schritte umbenennen oder umsortieren, Bugs bearbeiten
- Pausentimer auf dem Sperrbildschirm und als Live Activity aus Teil 1

## Folgen

- Story Points zählen mit ihrem aktuellen Wert. Ändert man sie nach dem Abhaken, ändert sich auch die Summe der Woche.
- Ein entfernter Schritt behält seine XP. Ein neu angelegter Schritt ist ein neues Element und bringt beim ersten Haken wieder 20 DEV.
- Die Fokus-Session lebt im Speicher der App. Wird die App beendet, nicht nur in den Hintergrund gelegt, ist die laufende Session verloren, ohne festgehalten zu werden. Das gilt ebenso für die Satzpause aus Teil 1.
- Liegt die App im Hintergrund, vibriert sie am Ende nicht.
- Für Heatmap und Story Points liest die Lens die Ereignisse der letzten 16 Wochen des Kontos.
- Ob Tabs oder Spalten, hängt an der Breite der Lens, nicht am Gerät.

## Im Code und geprüft durch

- `packages/lenses/src/lenses/dev/workflow.ts` und `packages/lenses/src/focus.ts`, geprüft durch `packages/lenses/test/dev.test.ts`.
- `apps/app/src/lenses/dev/` (Lens, Lesen und Schreiben, Formular), `apps/app/src/focus/` (Session, Fokus-Aktion, Ereignis), das Zurücksetzen in `apps/app/src/quests/actions.ts`, der Fortschritt in `apps/app/src/quests/rows.ts` und die Taste F in `apps/app/app/(tabs)/quests.tsx`, geprüft durch `apps/app/test/dev.test.ts`, `e2e/dev.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
