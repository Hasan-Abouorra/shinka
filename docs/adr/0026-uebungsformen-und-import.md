# 0026 Schritt 6, Teil 3: Übungsformen und Import aus CSV in der Sprach-Lens

- Status: festgelegt am 22. Dezember 2026 für Roadmap-Schritt 6, Teil 3, umgesetzt in Pull Request #10. Die Punkte 1 bis 4 hat Hasan am 22. Dezember 2026 entschieden; die übrigen folgen dem Konzept, E5 (ADR 0005), E6 (ADR 0006), E8 (ADR 0008) und E21 (ADR 0024). Punkt 1 ersetzt den Schalter „Eintippen“ aus E21 (ADR 0024, Punkt 14) durch eine Leiste; Punkt 2 ergänzt das Tagesziel aus E21 (Punkte 11, 13 und 14) um wiedererkannte Karten. Sonst ändert keine Entscheidung hier eine freigegebene. Am 22. Dezember 2026 hat Hasan dieses ADR als E23 freigegeben.
- Grundlage: Konzept, Abschnitt „Sprachlernmodul“ mit der Tabelle der Übungsformen („Nur Abruf-Übungen verändern den Plan“), Gamification (eine bewertete Karte 2 LNG) und Datenschutz (Vokabeln als CSV); E5, E6, E8, E14 (ADR 0017) und E21

## Kontext

Teil 1 von Schritt 6 brachte Karteikarte und Eintippen mit FSRS und den Export der Vokabeln als CSV (E21), Teil 2 die Wissens-Lens (E22). Das Konzept nennt vier weitere Übungsformen. Lückentext und Hören sind Abruf-Übungen und planen neu nach FSRS. Multiple Choice und Zuordnen sind Wiedererkennen: Sie zählen fürs Tagesziel, ändern aber keine Abstände, weil Wiedererkennen leichter fällt.

Das Lernprotokoll `review_logs` kennt seit V3 die Methoden `flashcard`, `typing`, `cloze` und `listening`. Für Wiedererkennen gab es noch keinen Ort. Einen Import aus CSV gab es nicht.

## Entscheidung

### Von Hasan entschieden

1. **Übungsform oben in der Lens wählen.** Eine Leiste über der Karte: Karteikarte, Eintippen, Lückentext, Hören, Multiple Choice, Zuordnen. Passt die gewählte Form nicht zur Karte, kommt die Karte als Karteikarte, mit einem Satz, warum. Die Leiste ersetzt den Schalter „Eintippen“.
2. **Wiedererkennen: für heute erledigt, 1 LNG.** Eine schon gelernte Karte, richtig gewählt oder zugeordnet, zählt für heute als erledigt und bringt 1 LNG. Ihr Plan nach FSRS bleibt.
3. **Lückentext automatisch, sonst [Klammern].** Die App sucht das Wort im Beispielsatz. Stehen eckige Klammern im Satz, ist das Eingeklammerte die Lücke, auch in anderer Form: „Ayer [bebí] agua.“
4. **Import wie der Export, Doppelte überspringen.** Spalten wie im CSV-Export, erkannt am Schlüssel oder an der Beschriftung eines Feldes; ohne Kopfzeile Wort und Bedeutung. Wörter, die es schon gibt, bleiben unverändert.

### Übungsformen

5. **Lückentext** gilt für Karten rückwärts (Bedeutung → Wort) mit Beispielsatz.
   - Die Lücke: zuerst eckige Klammern. Sonst sucht die App die Antwortfelder der Vorlage als ganzes Wort im Satz, ohne Unterschied in Groß- und Kleinschreibung und ohne Akzente. In Schriften ohne Leerzeichen (Chinesisch, Japanisch, Thai) genügt das Wort als Teil des Satzes.
   - Der Satz steht mit Lücke da, darunter die Bedeutung als Hinweis. Die Antwort prüft die App wie beim Eintippen gegen das Wort in der Lücke, mit der Einstellung der Sprache für Akzente. Bewertet wird wie beim Eintippen (E8), gespeichert mit der Methode `cloze`.
   - Ohne passenden Satz kommt die Karte als Karteikarte. Die Klammern zeigt keine Karte an; im Formular erklärt ein Satz unter dem Beispielsatz, wofür sie da sind.
6. **Hören** gilt für Karten vorwärts (Wort → Bedeutung).
   - Die Systemstimme des Geräts liest vor, was vorn auf der Karte stünde, etwa „der Hund“ oder das arabische Wort mit Vokalzeichen, in der Sprache des Codes (`expo-speech`). Das Wort steht dabei nicht auf der Karte.
   - Getippt wird in der gelernten Sprache. Richtig sind die Antwortfelder der Vorlage und das Vorgelesene. Bewertet wird wie beim Eintippen, gespeichert mit der Methode `listening`.
   - Auf dem Telefon liest die Stimme von selbst; der Browser liest erst nach einem Tipp auf „Anhören“. Fehlt eine Stimme, sagt die App das; die Karte bleibt beantwortbar.
7. **Multiple Choice** gilt für Karten, die schon gelernt sind; eine neue Karte lernt man zuerst mit einer Abruf-Übung.
   - Vier Antworten: vorwärts Bedeutungen, rückwärts Wörter. Die drei falschen kommen aus anderen Einträgen der Sprache, ohne doppelte. Die Reihenfolge mischt ein fester Wert aus Karte und Tag, damit sie auf allen Geräten gleich ist.
   - Gibt es keine drei anderen Antworten, kommt die Karte als Karteikarte.
   - Richtig ist Wiedererkennen nach Punkt 2. Falsch zeigt die richtige Antwort; die Karte kommt nach den übrigen noch einmal, gespeichert wird nichts.
8. **Zuordnen** ist eine Runde aus bis zu fünf Karten des Tages, die schon gelernt sind, je Eintrag eine.
   - Links die Wörter, rechts die Bedeutungen gemischt; erst ein Wort, dann seine Bedeutung.
   - Ein richtiges Paar ist Wiedererkennen nach Punkt 2. Ein falsches zeigt „Passt nicht“ und zählt nicht.
   - Die Runde bleibt stehen, bis alle Paare verbunden sind. Fehlen zwei passende Karten, kommt die nächste Karte einzeln als Karteikarte.

### Wiedererkennen

9. **Ereignis `language.card_recognized`, Version 1,** mit Karte, Tag und Methode (`multiple_choice` oder `matching`).
   - Der fachliche Schlüssel `language.card_recognized:{cardId}:{day}` lässt den Server jede Karte je Tag einmal zählen (E5), auch wenn zwei Geräte sie wiedererkennen. Das Gerät prüft den Schlüssel vorher selbst.
   - 1 LNG je Ereignis.
   - Kein Eintrag im Lernprotokoll: Dort stehen nur Abruf-Übungen, und nur sie sieht FSRS (Konzept, E8).
   - Das Schema gilt für Zod, Ajv und Java gleich; die Vorlage des Schlüssels steht in `DedupKeys`. Eine neue Tabelle oder Migration braucht es nicht.
10. **Tagesplan.**
    - Eine heute wiedererkannte, schon gelernte Karte fällt für heute aus dem Plan; ihr Termin bleibt.
    - Wiedererkennen einer neuen Karte zählt nicht.
    - Das Tagesziel ist erreicht, wenn heute bewertet oder wiedererkannt wurde und nichts mehr fällig oder neu ist. Dann hakt die App die tägliche Quest ab wie nach einer Bewertung.
11. **Anzeige.** Der Ring zählt Bewertungen und wiedererkannte Karten. Die XP-Zeile zeigt etwa „1 Bewertung heute · 2 wiedererkannt · +4 XP Languages“; ohne Wiedererkennen bleibt sie wie bisher. Die Zeile in Liste und Board rechnet mit denselben Regeln.

### Import aus CSV

12. **„Aus CSV importieren“** in der Lens öffnet die Dateiauswahl des Geräts (`expo-document-picker`). Die App liest UTF-8 mit oder ohne Byte Order Mark, Komma, Semikolon oder Tab als Trennzeichen (aus der ersten Zeile erkannt) und Anführungszeichen nach RFC 4180. Grenzen: 2 MB und 2.000 Einträge je Datei.
13. **Spalten.**
    - Eine Kopfzeile erkennt die App an Schlüsseln wie `word` und `meaning` oder an Beschriftungen der Vorlage wie „Bedeutung“, dazu `language` oder „Sprache“, `code` und `tags`. Unbekannte Spalten nennt die Vorschau.
    - Ohne Kopfzeile ist die erste Spalte das Wort, die zweite die Bedeutung.
    - Zeilen mit dem Code einer anderen Sprache überspringt der Import; es zählt die Hauptsprache, `es-MX` ist also Spanisch.
    - Tags wie im Formular, getrennt durch Komma oder Semikolon.
14. **Doppelte.** Zwei Einträge sind gleich, wenn ihr erstes gefülltes Antwortfeld gleich ist, nach Unicode NFC und ohne Unterschied in Groß- und Kleinschreibung. Das gilt gegen die Einträge der Sprache und innerhalb der Datei. Doppelte bleiben unverändert.
15. **Erst die Vorschau, dann der Import.**
    - Die Lens zeigt zuerst etwa „6 neu · 1 schon vorhanden · 1 in anderer Sprache“ und Hinweise mit Zeilennummer, etwa „Zeile 10: Bedeutung fehlt.“
    - Gespeichert wird erst nach „Importieren“. Jeder Eintrag entsteht wie im Formular mit zwei Karten, einer nach dem anderen; die Lens zeigt den Fortschritt und danach „6 Einträge importiert, dazu 12 Karten.“
16. `tagsOf` zieht von der App nach `@shinka/lenses`, damit Formular und Import dieselbe Regel nutzen. Das Verhalten bleibt gleich.

### Prüfung

17. **Tests.**
    - Vitest prüft in `packages/srs` die Lücke (Klammern, Wortgrenzen, Akzente, Schriften ohne Leerzeichen), die Antworten für Multiple Choice, die Runde fürs Zuordnen und den Tagesplan mit Wiedererkennen. In `packages/lenses` prüft es den Import: Trennzeichen, Anführungszeichen, Kopfzeile nach Schlüssel oder Beschriftung, ohne Kopfzeile, Doppelte, andere Sprache und Grenzen. In `packages/core` prüft es Ereignis, Schlüssel und XP, in `contracts` das neue Schema mit Fixtures. In der App prüft es, welche Form eine Karte bekommt, die Runde, das Schreiben samt Schlüssel und den Plan.
    - JUnit: `DedupKeysTest` mit der Vorlage des neuen Schlüssels. Die Parität der Schemas mit dem Java-Validator prüft die CI.
    - Der Browser-Test `e2e/language-exercises.mjs` prüft mit einem Smartphone und einem Desktop gegen die echten Dienste:
      - den Import mit Vorschau und den zweiten Import ohne Neues;
      - Lückentext und Hören mit der Stimme des Browsers;
      - Multiple Choice mit zurückgestellter Karte und Zuordnen mit falschem Paar;
      - das Tagesziel durch Wiedererkennen;
      - beim Server die Methoden, die Ereignisse mit Schlüssel und 18 XP auf dem anderen Gerät.
    - Der Emulator-Ablauf ergänzt die Sprach-Lens um Hören mit einer falschen Antwort. `e2e/android/run.sh` prüft die Bewertung mit der Methode `listening` samt Ereignis in PostgreSQL.
    - Geänderte bestehende Tests: `e2e/language.mjs` tippt weiter auf `language-typing`, das jetzt „Eintippen“ in der Leiste ist; `packages/core/test/xp.test.ts` zählt das neue Ereignis mit. Keiner prüft weniger als vorher.

## Nicht in diesem Teil

- Vorlesen auf der Karteikarte und die Wahl einer Stimme.
- Ziel, Lerntage und Serie je Sprache und das Gesamtbild aller Sprachen.
- Eigene Schriften für Arabisch, Japanisch und weitere.
- Bestehende Einträge per Import ändern, Anki-Pakete importieren.

## Folgen

- Multiple Choice und Zuordnen stehen nicht im Lernprotokoll und ändern weder Termin noch Stufe eines Wortes.
- Eine heute wiedererkannte Karte kommt heute nicht mehr, auch wenn sie fällig ist. Fällig bleibt sie, bis eine Abruf-Übung sie bewertet.
- Erkennen zwei Geräte dieselbe Karte am selben Tag ohne Netz, zählt der Server sie einmal (E5).
- Ein Import ohne Netz kommt nach und nach beim Server an, jeder Eintrag vor seinen Karten.
- Was die Stimme vorliest, hängt vom Gerät ab; ohne Stimme für die Sprache liest die App nichts vor.

## Im Code und geprüft durch

- `packages/srs/src/exercises.ts` und `session.ts`, geprüft durch `packages/srs/test/exercises.test.ts`.
- `packages/lenses/src/lenses/language/csv.ts` und `index.ts`, geprüft durch `packages/lenses/test/language-import.test.ts`.
- `packages/core/src/events.ts` und `xp.ts`, geprüft durch `packages/core/test/events.test.ts` und `xp.test.ts`; `contracts/schemas/event.language.card_recognized.v1.schema.json` mit Fixtures.
- Server: `DedupKeys` in `shinka-domain`, geprüft durch `DedupKeysTest`.
- App: `apps/app/src/languages/exercises.ts`, `data.ts`, `day.ts`, `hooks.ts` und `read-file.ts`, `apps/app/src/lenses/language/` mit `exercises.tsx` und `import.tsx`; geprüft durch `apps/app/test/language-exercises.test.ts`, `e2e/language-exercises.mjs`, `e2e/language.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
