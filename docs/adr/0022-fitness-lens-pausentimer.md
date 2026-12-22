# 0022 Schritt 5, Teil 1: Fitness-Lens mit Pausentimer ohne Netz

- Status: festgelegt am 20. Dezember 2026 für Roadmap-Schritt 5, Teil 1, umgesetzt in Pull Request #6. Die Punkte 1 bis 4 hat Hasan am 20. Dezember 2026 entschieden; die übrigen folgen dem Konzept, dem Prototyp und E17. Punkt 7 ändert als Folge von Punkt 2 eine Einzelheit aus E17 (ADR 0020, Punkt 8); sonst ändert keine Entscheidung hier eine freigegebene. Am 20. Dezember 2026 hat Hasan dieses ADR als E19 freigegeben, die Änderung an E17 eingeschlossen.
- Grundlage: Konzept, Lens-Tabelle (Fitness), Abschnitte „UX auf Mobile, Tablet und Desktop“, Datenmodell, Konfliktregeln und Gamification; Prototyp mit der Lens „Fitness“; E5 (ADR 0005), E6 (ADR 0006), E17 (ADR 0020)

## Kontext

Roadmap-Schritt 5 heißt „Dev- und Fitness-Lens bauen, einschließlich Pausentimer ohne Netz.“ Bis hier zeigten die Details einer Fitness-Quest die Sätze aus der Schnellerfassung nur als Liste. Das Konzept beschreibt die Fitness-Lens als „Einhandbedienung im Gym“: eine Spalte mit großen Übungskarten, Gewicht und Wiederholungen per Stepper, Satz abhaken startet die Pause, der Pausentimer fest am unteren Rand. Als Fortschritt nennt es das Volumen im Vergleich zur letzten Einheit, Bestleistungen und das Kampagnenziel. Im Trainingsmodus bleibt der Bildschirm an, und alles funktioniert offline.

Das Datenmodell aus E5 kannte Sätze als eigene Zeilen (`item.set.v1`) und das Ereignis `fitness.set_logged` mit dem fachlichen Schlüssel `fitness.set_logged:{itemId}`. Für wiederkehrende Trainings reichte das nicht: Dieselbe Satz-Zeile in der nächsten Woche erneut abzuhaken, hätte denselben Schlüssel ergeben, und weder XP noch Verlauf wären angekommen.

## Entscheidung

### Von Hasan entschieden

1. **Zwei Teile.** Teil 1 bringt die Fitness-Lens mit Pausentimer, Teil 2 die Dev-Lens. Jeder Teil hat ein eigenes ADR und einen eigenen Pull Request.
2. **Übungsplan und Sätze je Einheit.** Die Quest enthält Übungen als Plan mit Sätzen × Wiederholungen, Gewicht und Pause. Jeder abgeschlossene Satz ist eine eigene Zeile mit seiner Einheit. So bleibt der Verlauf für „Letztes Mal“, Volumen und Bestleistungen erhalten, und wiederkehrende Trainings bringen jedes Mal XP. Kern, Server-Code und Datenbankschema bleiben unverändert.
3. **Pausentimer in der App, ohne Netz.** Die Pause läuft im Trainingsmodus in der App und stimmt auch nach Sperren und Entsperren. Der Bildschirm bleibt an, am Ende vibriert das Telefon. Sperrbildschirm und Live Activity folgen später.
4. **Abschluss per Knopf.** Nach dem letzten geplanten Satz zeigt die Lens eine Zusammenfassung mit „Training abschließen“. Früher abschließen und Zusatzsätze gehen auch. Abschließen ist Abhaken mit derselben XP-Regel.

### Datenmodell

5. **Neue Elementart und neue Version.** Beide sind lens-eigene Schemas; der Server prüft sie über die exportierten JSON Schemas (ADR 0006, 0010).
   - `item.exercise.v1`: `name` (1 bis 80 Zeichen), `sets` (1 bis 20), `reps` (1 bis 1000), `weightKg` (0 bis 1000 oder `null` für Körpergewicht), optional `restSeconds` (0 bis 900, ohne Angabe 90).
   - `item.set.v2`: `exercise` (Name beim Absolvieren), `occurrence` (Einheit), `reps`, `weightKg`, optional `exerciseId` (Übung des Plans) und `rpe`. Abgeschlossene Sätze werden mit `done = true` angelegt.
   - Version 1 wird zu Version 2 mit der Einheit `once`. Sätze der Version 1 legte bisher nur die Schnellerfassung als Plan an; eine ausgelieferte App gab es noch nicht.
6. **Einheit.** Die Einheit ist bei wiederkehrenden Quests der fällige Termin, sonst `once`, genau wie beim Abhaken (`occurrenceOf`, ADR 0020). Nach dem Abhaken springt ein wiederkehrendes Training weiter, und die nächste Einheit beginnt leer.
7. **Schnellerfassung.** „Bankdrücken 4x8 mit 80 kg“ legt jetzt eine Übung mit vier geplanten Sätzen an statt vier Satz-Zeilen. Das ersetzt in ADR 0020, Punkt 8, die Art `set` durch `exercise`; die Grenze von 20 Sätzen bleibt.
8. **Ereignis.** `fitness.set_logged` bleibt unverändert. Es trägt die ID der neuen Satz-Zeile; jeder Satz bringt seine XP so genau einmal, auch bei wiederkehrenden Trainings und doppeltem Upload.

### Lens

9. **Aufbau wie im Prototyp.** Oben stehen Dauer, Volumen und Sätze, darunter der aktuelle Satz mit großen Steppern und „Satz abschließen“. Es folgen die Übungskarten, „Übung hinzufügen“ und „Volumen im Vergleich“. Darunter bleiben die gemeinsamen Teile der Details: Status, Termin, Priorität, Aufräumen.
   - Gewicht ändert sich in Schritten von 2,5 kg; unter 2,5 kg wird es Körpergewicht, von dort aus fügt „+“ Zusatzgewicht hinzu. Wiederholungen ändern sich einzeln, von 1 bis 1000.
   - Übungen lassen sich anlegen, bearbeiten und nach Rückfrage aus dem Plan nehmen. Absolvierte Sätze bleiben dabei im Verlauf.
10. **Nächster Satz.** Die Lens folgt dem Plan: erst alle Sätze einer Übung, dann die nächste. Ein Tipp auf eine Übung wählt deren nächsten Satz, nach dem Plan auch als Zusatzsatz. Die Stepper übernehmen den letzten Satz dieser Übung in der Einheit, sonst den Plan.
11. **Verlauf.**
    - „Letztes Mal“ ist der Satz mit derselben Nummer in der letzten früheren Einheit mit dieser Übung. Dieselbe Übung erkennt die Lens am Übungsplan oder am Namen ohne Groß- und Kleinschreibung, auch aus anderen Quests.
    - „Volumen“ ist Wiederholungen mal Gewicht über alle Sätze der Einheit; Körpergewicht zählt mit 0 kg. Verglichen wird mit dem Volumen derselben Übungen in ihrer jeweils letzten Einheit.
    - Eine Bestleistung ist ein schwererer Satz, bei gleichem Gewicht einer mit mehr Wiederholungen. Der allererste Satz einer Übung zählt nicht. Die Lens kündigt eine Bestleistung vor dem Satz an und meldet sie danach; die Zusammenfassung zählt sie.
12. **XP.** Nach dem Konzept bringt jeder Satz 5 FIT. Das Training abzuschließen bringt XP wie das Abhaken, mit dem Aufwand aus der geplanten Dauer (E17).
13. **Pausentimer.**
    - Nach einem Satz startet die Pause der Übung, sofern danach ein geplanter Satz folgt. Sie zeigt, was danach kommt, und bietet „+15 s“ und „Weiter“.
    - Die Pause speichert ihr Ende als Zeitpunkt. Sie stimmt deshalb auch, wenn das Telefon gesperrt war oder die App im Hintergrund nicht gerechnet hat.
    - Es gibt eine Pause für die ganze App; sie läuft weiter, wenn man kurz in die Liste wechselt.
    - Am Ende vibriert das Telefon, sofern die App läuft, und die Lens zeigt acht Sekunden lang „Pause vorbei“. Kehrt die App aus dem Hintergrund zurück, gilt eine abgelaufene Pause sofort als vorbei.
14. **Trainingsmodus.** Solange die Lens eines offenen Trainings auf Smartphone oder Tablet zu sehen ist, bleibt der Bildschirm an (`expo-keep-awake`). Der Hinweis „Bildschirm bleibt an“ erscheint nur, wenn das wirklich geklappt hat; im Browser braucht es dafür die Wake-Lock-API und einen sicheren Ursprung.
15. **Liste und Board.** Bei Fitness-Quests zeigt die Meta-Zeile „x von y Sätzen“: absolvierte Sätze der laufenden Einheit von den geplanten. Andere Quests zählen wie bisher erledigte Elemente, ohne Übungen und Sätze. Seit E20 (ADR 0023, Punkt 12) zeigen Dev-Quests stattdessen Schritte und offene Bugs, seit E21 (ADR 0024, Punkt 14) Sprach-Quests ihr Tagespensum und seit E22 (ADR 0025, Punkt 14) Wissens-Quests ihre Teilfragen und den Lesefortschritt.
16. **Android.** Die App fordert `android.permission.VIBRATE` an, damit die Pause am Ende vibrieren kann.

### Prüfung

17. **Tests.**
    - Vitest prüft die Trainingslogik in `packages/lenses` sowie Pausentimer, Formular und Beschriftungen in der App.
    - Beispiel-Nutzlasten für beide neuen Schemas laufen durch Zod, Ajv und den Java-Validator.
    - Der Browser-Test `e2e/fitness.mjs` prüft die Lens mit einem Smartphone ohne Netz und einem Desktop gegen die echten Dienste.
    - Der Emulator-Ablauf trainiert mit der Fitness-Lens. `e2e/android/run.sh` prüft danach Sätze und Ereignisse in PostgreSQL und die Berechtigung zum Vibrieren.

## Nicht in diesem Teil

- Pausentimer auf dem Sperrbildschirm, als Live Activity oder als Mitteilung, wenn die App im Hintergrund ist
- Eingabe der RPE; das Feld gibt es im Schema bereits
- Kampagnenziel, weil es Kampagnen noch nicht gibt; Verteilung auf Muskelgruppen aus dem Prototyp
- Progressionsvorschlag aus dem Desktop-Prototyp
- Einen Satz rückgängig machen oder nachträglich korrigieren
- Fokus-Sessions; sie kommen mit der Dev-Lens in Teil 2

## Folgen

- Benennt man eine Übung um, beginnt ihr Verlauf über den Namen neu; innerhalb derselben Quest hält der Übungsplan die Sätze zusammen.
- Ein abgeschlossener Satz lässt sich in diesem Teil nicht zurücknehmen; seine XP bleiben.
- Liegt die App im Hintergrund, endet die Pause ohne Vibration; die Lens zeigt beim Zurückkehren „Pause vorbei“.
- Für Verlauf und Bestleistungen liest die Lens alle Sätze des Kontos. Für die Mengen des MVP reicht das; bei sehr vielen Sätzen braucht es später eine Begrenzung.
- Die Schemas des Servers kommen aus den exportierten Dateien. Sätze der Version 1 nimmt er weiter an.

## Im Code und geprüft durch

- `packages/lenses/src/lenses/fitness/` (Schemas, `workout.ts`) und `occurrenceOf` in `packages/lenses/src/quests.ts`, geprüft durch `packages/lenses/test/workout.test.ts` und `quests.test.ts`.
- `contracts/schemas/item.exercise.v1` und `item.set.v2` mit Beispiel-Nutzlasten in `contracts/fixtures`.
- `apps/app/src/lenses/fitness/` (Lens, Pausentimer, Trainingsmodus, Lesen und Schreiben), `apps/app/src/quests/rows.ts` (Fortschritt in Liste und Board) und die Details in `apps/app/src/quests/quest-details.tsx`, geprüft durch `apps/app/test/fitness.test.ts`, `e2e/fitness.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
