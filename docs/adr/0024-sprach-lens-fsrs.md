# 0024 Schritt 6, Teil 1: Sprach-Lens mit frei angelegten Sprachen und FSRS

- Status: festgelegt am 22. Dezember 2026 für Roadmap-Schritt 6, Teil 1, umgesetzt in Pull Request #8. Die Punkte 1 bis 4 hat Hasan am 22. Dezember 2026 entschieden; die übrigen folgen dem Konzept, dem Prototyp, E8 (ADR 0008), E14 (ADR 0017) und E17 bis E20. Punkt 14 ergänzt E19 (ADR 0022, Punkt 15) und E20 (ADR 0023, Punkt 12) für Sprach-Quests; sonst ändert keine Entscheidung hier eine freigegebene. Am 22. Dezember 2026 hat Hasan dieses ADR als E21 freigegeben.
- Grundlage: Konzept, Abschnitte „Sprachlernmodul“ (Sprache anlegen, Einträge und Karten, Übungsformen, Wiederholung nach FSRS, Tagesziele, Schriften und Schreibrichtung), Lens-Tabelle (Sprache), Gamification und Datenmodell; Prototyp mit der Lens „Sprache“; E8 (ADR 0008), E5 (ADR 0005), E6 (ADR 0006), E13 (ADR 0015), E14 (ADR 0017), E17 bis E20 (ADR 0020 bis 0023)

## Kontext

Roadmap-Schritt 6 heißt „Sprach- und Wissens-Lens bauen, mit frei anlegbaren Sprachen und Wiederholung nach FSRS.“ Bis hier legte die App Sprach-Quests als allgemeine an (E17). FSRS gab es seit Schritt 1 als eigenes Paket `@shinka/srs` (ADR 0008), die Tabellen des Moduls noch nicht.

Das Konzept beschreibt Sprachen als Daten: Jede Sprache legt der Nutzer selbst an, mit Code, Schreibrichtung, Ausgangssprache, Tagespensum und Ziel-Behaltensquote. Ein Eintrag hält alle Felder eines Wortes nach einer Vorlage der Sprache; aus ihm entstehen Karten in beide Richtungen. Die Lens ist für kurze Runden mit einer Hand gebaut: Karte umdrehen, in vier Stufen bewerten, dazu Tagesziel, Prognose und Beherrschungsstufe je Wort. Jede Sprache erzeugt eine tägliche Quest, etwa „Spanisch: 18 fällig, 5 neu“; eine bewertete Karte bringt 2 LNG.

## Entscheidung

### Von Hasan entschieden

1. **Drei Teile, Sprache zuerst.** Teil 1: Sprachen, Einträge, Karteikarte und Eintippen mit FSRS, die tägliche Quest und der Vokabel-Export als CSV. Teil 2: die Wissens-Lens. Teil 3: Lückentext, Hörverständnis, Multiple Choice, Zuordnen und der Import aus CSV.
2. **Neue Sprache über ein Formular, die Schnellerfassung führt hin.** Erkennt die Schnellerfassung eine Sprache, die noch nicht angelegt ist, öffnet sie das Formular mit Name und Tagespensum aus dem Text.
3. **Die tägliche Quest hakt sich selbst ab,** sobald das Tagespensum geschafft ist: alle fälligen Karten und die neuen des Tages. Danach ist eine Bonusrunde möglich.
4. **Ein Stapel je Sprache, Themen als Tags.** Es gibt keine Decks; Einträge tragen Tags wie „Essen“ oder „Verben“.

### Datenmodell

5. **Migration V3 mit fünf neuen Tabellen.** Bestehende Tabellen bleiben unverändert.
   - `languages`: Name (1 bis 60 Zeichen), Code nach BCP 47, Ausgangssprache `de` oder `en`, neue Karten pro Tag (0 bis 200, Standard 10), Ziel-Behaltensquote in Prozent (70 bis 97, Standard 90), Akzente und Vokalzeichen ignorieren (Standard an) und `daily_quest_id`, der Verweis auf die tägliche Quest. Wird die Quest gelöscht, wird der Verweis leer.
   - `vocab_templates` und `vocab_entries` mit Nutzlast und Version wie Quests; Einträge haben Tags als eigene JSON-Spalte.
   - `cards`: eine Karte je Eintrag und Richtung `forward` oder `reverse`, eindeutig je Eintrag und Richtung.
   - `review_logs`: Karte, Stufe 1 bis 4, Übungsform (`flashcard`, `typing`, `cloze`, `listening`), Zeitpunkt, lokaler Tag, Dauer bis eine Stunde. Nur anhängen; ein Trigger verbietet Änderungen. Es gibt keinen Fremdschlüssel zur Karte: Das Lernprotokoll bleibt, auch wenn eine Karte gelöscht wird.
   - Die vier Tabellen mit Feldern bekommen Löschvermerke und Schutz vor Wiederauferstehung wie die übrigen (E13).
   - Der Server prüft Vorlagen und Einträge gegen die neuen Schemas und hängt Bewertungen idempotent an. PowerSync bekommt fünf Streams mit dem Filter auf aktive Konten.
   - Den Kartenzustand rechnet jedes Gerät bei jeder Änderung aus allen Bewertungen (E8). `card_states` bleibt `local-only` und in Teil 1 ungenutzt.
6. **Schemas.** `vocab.template.v1` beschreibt 2 bis 12 Felder mit Schlüssel, Beschriftung, Pflicht und Schrift (`target` für die gelernte Sprache, `base` für die Ausgangssprache), die Vorder- und Rückseite beider Richtungen und 1 bis 4 Antwortfelder der gelernten Sprache. `vocab.entry.v1` hält 1 bis 12 Felder als Schlüssel und Wert bis 1.000 Zeichen. Die App speichert keine leeren Felder und bis zu zehn Tags zu je 40 Zeichen. Das Feld `deckId` der Sprach-Quest bleibt unbenutzt (Punkt 4).
7. **Vorlagen.** Beim Anlegen kopiert die App die Vorlage zur Hauptsprache des Codes aus dem Konzept: Spanisch (Wort, Bedeutung, Genus, Konjugation, Beispielsatz), Deutsch (Wort, Artikel, Plural, Bedeutung, Beispielsatz), Arabisch (Wort ohne und mit Vokalzeichen, Wurzel, Umschrift, Bedeutung, Beispielsatz), Englisch (Wort, Aussprache in IPA, Bedeutung, Beispielsatz) und Japanisch (Wort, Lesung in Kana, Bedeutung, Beispielsatz). Alle anderen Sprachen bekommen Wort, Bedeutung und Beispielsatz. Je Sprache gibt es eine Vorlage.

### Sprache anlegen

8. **Formular.**
   - Felder: Name, Code nach BCP 47, Ausgangssprache Deutsch oder Englisch, neue Karten pro Tag, Ziel-Behaltensquote und „Beim Eintippen Akzente und Vokalzeichen ignorieren“. Fehlertexte sagen, was zu ändern ist.
   - Der Code folgt dem Namen („Spanisch“ ergibt `es`), bis man ihn selbst ändert. Die Schreibrichtung ergibt sich aus dem Code: Arabisch, Hebräisch, Persisch, Urdu und weitere laufen von rechts nach links; eine Schrift im Code wie `-Arab` geht vor.
   - Beim Anlegen entstehen zuerst die tägliche Quest (Titel wie die Sprache, täglich, heute fällig, Nutzlast mit der Sprache), dann die Sprache mit Verweis auf die Quest, dann die Vorlage. Die Sprache bekommt dafür ihre ID vorab; so kommen die Zeilen beim Server in einer Reihenfolge an, in der jeder Verweis schon gilt. Danach öffnet sich die tägliche Quest.
   - „Sprache bearbeiten“ nutzt dasselbe Formular. Ein neuer Name benennt die tägliche Quest mit um; die Vorlage bleibt, auch wenn sich der Code ändert.
9. **Schnellerfassung und Befehlspalette.**
   - Eine erkannte Sprache passt zu einer angelegten, wenn der Name gleich ist oder die Hauptsprache des Codes: „Spanisch“ findet auch „Spanisch (Mexiko)“ mit `es-MX`. Ohne Namen im Text gilt die einzige angelegte Sprache. Passen mehrere, gilt keine.
   - Passt eine, entsteht eine Sprach-Quest mit Verweis auf die Sprache, etwa „Spanisch Vokabeln Kapitel 3“. Ihre Details zeigen dieselbe Lens; abgehakt wird sie von Hand wie andere Quests.
   - Passt keine, sagt die Schnellerfassung das und bietet „Spanisch anlegen“ an; das ersetzt sie durch das vorausgefüllte Formular. „Quest anlegen“ legt wie bisher eine allgemeine Quest an. Die Befehlspalette ordnet genauso ein und nennt ohne passende Sprache den Weg über die Schnellerfassung.

### Karten und Wiederholung

10. **Zwei Karten je Eintrag.** Vorwärts steht das Wort vorn (bei Arabisch das vokalisierte, falls vorhanden), rückwärts die Bedeutung. Neue Karten kommen höchstens eine je Eintrag und Tag: Die zweite Richtung wartet bis zu einem Tag, an dem keine Karte des Eintrags bewertet wurde.
11. **Tagespensum.**
    - Dran sind alle Karten, die heute fällig sind, auch Lernschritte später am Tag, und neue Karten bis zur Zahl des Tages. Reihenfolge: jetzt fällige, dann neue (ältester Eintrag zuerst, vorwärts vor rückwärts), dann später am Tag fällige, etwa nach „Nochmal“.
    - Das Tagesziel ist erreicht, wenn heute mindestens eine Karte bewertet wurde und nichts mehr fällig oder neu ist. Seit E23 (ADR 0026, Punkt 10) zählt dafür auch eine heute wiedererkannte Karte.
    - Die Bonusrunde bringt je Tipp fünf weitere neue Karten, solange es Einträge mit ungelernten Karten gibt.
12. **Bewerten.**
    - Karteikarte: umdrehen und mit Nochmal, Schwer, Gut oder Leicht bewerten; jeder Knopf zeigt, wann die Karte wiederkommt.
    - Eintippen gilt für Karten rückwärts, also in der gelernten Sprache; vorwärts wird weiter umgedreht. Verglichen wird normalisierter Text: Unicode NFC, Leerraum, Groß- und Kleinschreibung nach dem Sprachcode, Satzzeichen am Rand. Auf Wunsch fallen Akzente, arabische und hebräische Vokalzeichen und Tatweel weg, Alef-Formen werden gleich. Varianten trennt `, ; / |`; Klammern dürfen fehlen. Als Tippfehler gilt bis zwei Zeichen kein, bis acht ein, darüber zwei Abweichungen. Richtig zählt als Gut, ein Tippfehler als Schwer, falsch als Nochmal (E8); die App speichert das sofort und zeigt die Rückseite mit dem Urteil.
    - FSRS: ts-fsrs 5.4.2 ohne Streuung, Lernschritte 1 und 10 Minuten, die Ziel-Behaltensquote der Sprache (E8).
    - Jede Bewertung schreibt eine Zeile ins Lernprotokoll und das Ereignis `language.card_reviewed` ohne fachlichen Schlüssel: 2 LNG je Bewertung (Konzept, E8).
    - Zeitpunkte, die PowerSync vom Server liefert, bringt die App vor FSRS in die Form ISO 8601 mit Zone. Unlesbare Bewertungen übergeht sie, statt den Plan zu verhindern.
13. **Tägliche Quest.**
    - Erreicht eine Bewertung das Tagesziel, hakt die App die tägliche Quest ab, sofern sie heute oder früher fällig und offen ist; seit E23 (ADR 0026, Punkt 10) auch ein Wiedererkennen. Das nutzt das bestehende Abhaken: ein Ereignis `quest.completed` mit Schlüssel je Termin, 10 XP Basis für LNG (die Quest hat keine geplante Dauer), nächster Termin morgen.
    - Von Hand abhaken geht nicht. Die Details zeigen „Täglich · hakt sich ab, sobald das Tagespensum geschafft ist“; der Haken in der Liste und die Taste X zeigen diesen Hinweis.
    - Erreichen zwei Geräte das Ziel für denselben Tag, zählt der Server das Abhaken einmal (E5).
    - Bewertungen auf einem anderen Gerät haken auf dem Gerät ab, auf dem sie entstehen.

### Lens

14. **Aufbau wie im Prototyp.**
    - Ring des Tagesziels (Bewertungen heute von allen, die heute anstehen), „x fällig · y neu“ oder „Tagesziel erreicht“, die XP von heute. Seit E23 (ADR 0026, Punkt 11) zählen Ring und XP auch wiedererkannte Karten.
    - Die Karte mit Vorder- und Rückseite; Felder der gelernten Sprache folgen ihrer Schreibrichtung, auch in den Eingabefeldern. Darunter die vier Stufen und der Schalter „Eintippen“. Seit E23 (ADR 0026, Punkt 1) wählt eine Leiste über der Karte die Übungsform; sie ersetzt den Schalter.
    - Nach dem Ziel ein Systemfenster „Tagesziel erreicht“ mit „Bonusrunde starten“.
    - „Fällig in den nächsten 7 Tagen“ als Balken.
    - Der Wortschatz mit Suche, Filter nach Tags und der Stufe je Eintrag: Neu, Im Lernen, Vertraut, Gefestigt ab 21 Tagen Stabilität; ein Eintrag hat die niedrigste Stufe seiner Karten. Antippen öffnet Bearbeiten und Löschen; Löschen fragt nach, die Bewertungen bleiben.
    - „Eintrag hinzufügen“ mit den Feldern der Vorlage und Tags; das Formular bleibt für den nächsten Eintrag offen. Im Browser springt der Fokus dann ins erste Feld, auf dem Telefon nicht, damit die Tastatur die Bestätigung nicht verdeckt.
    - „Sprache bearbeiten“.
    - Auf dem Desktop dreht die Leertaste um, 1 bis 4 bewerten.
    - Liste und Board: Die Meta-Zeile einer Sprach-Quest zeigt „x fällig · y neu“, „Tagesziel erreicht“, „Heute nichts fällig“ oder „Noch keine Karten“, jede Minute neu berechnet. Das ergänzt E19, Punkt 15, und E20, Punkt 12. Seit E22 (ADR 0025, Punkt 14) zeigen Wissens-Quests dort ihre Teilfragen und den Lesefortschritt.

### Export

15. **Vokabeln als CSV** (E14, ADR 0017, Punkt 9): `GET /v1/account/export/vocabulary` liefert `text/csv` in UTF-8 mit Byte Order Mark, Zeilenende CRLF und Anführungszeichen nach RFC 4180. Je Eintrag eine Zeile mit Sprache, Code, je Feld der Vorlagen eine Spalte (Felder aller Sprachen in der Reihenfolge der Sprachen) und den Tags, durch Semikolon getrennt. Nur aus dem eigenen Konto; ein gesperrtes Konto bekommt wie beim JSON-Export 403. Der JSON-Export enthält die neuen Tabellen von selbst. Den Knopf in der App bringen Profil und Kontolöschung.

### Prüfung

16. **Tests.**
    - Vitest prüft Vorlagen, Einträge, Formular und Schnellerfassung in `packages/lenses`; Plan, Geschwisterregel, Pensum, Tagesziel, Bonusrunde, Prognose, Stufen und Eintippen (auch Arabisch und Türkisch) in `packages/srs`; beide Schemas mit Fixtures in `contracts`; Streams und Publikation in `packages/sync`. In der App prüft es Schreiben, Zuordnung von Sprachen, Karteninhalte, Beschriftungen, Zeitpunkte von PowerSync und die Befehlspalette.
    - JUnit (nur in CI): Upload mit den neuen Schemas und angehängten Bewertungen, der CSV-Export gegen PostgreSQL mit Anführungszeichen und fremdem Konto und die API von Upload bis CSV.
    - `db/tests/v3_language.sql` prüft die Migration.
    - Der Browser-Test `e2e/language.mjs` prüft mit einem Smartphone und einem Desktop gegen die echten Dienste: Sprache aus der Schnellerfassung, Einträge, Geschwisterregel, Eintippen ohne Akzent, dieselbe Karte ohne Netz auf zwei Geräten bewertet, Abhaken der täglichen Quest mit XP, Bonusrunde und CSV.
    - Der Emulator-Ablauf legt eine Sprache aus der Schnellerfassung an, dazu einen Eintrag, und bewertet eine Karte. `e2e/android/run.sh` prüft Sprache, tägliche Quest, Karten, Bewertung und Ereignis in PostgreSQL.
    - Geänderte bestehende Tests: `db/tests/v1_sync.sql` zählt elf statt sieben Tabellen mit Feldstempeln; `packages/sync/test/migration.ts` liest alle Migrationen statt nur V1; `AccountData.fillEveryTable` füllt die neuen Tabellen, weil der Test der Kontolöschung Zeilen in jeder Tabelle eines Kontos verlangt; `PostgresUploadTest` erwartete noch keine Tabelle `languages` und prüft jetzt, dass sie bekannt ist und eine erfundene Tabelle unbekannt bleibt. Keiner prüft weniger als vorher.

## Nicht in diesem Teil

- Die Wissens-Lens (Teil 2).
- Lückentext, Hörverständnis und Vorlesen, Multiple Choice, Zuordnen, Import aus CSV (Teil 3).
- Felder einer Vorlage bearbeiten, mehrere Vorlagen je Sprache, eine Sprache löschen.
- Ziel und Niveau einer Sprache, Lerntage und ein Tagespensum in Minuten.
- Persönliche FSRS-Parameter aus dem Lernprotokoll, tatsächliche gegen Ziel-Behaltensquote, Lernzeit pro Woche und das Gesamtbild aller Sprachen.
- Combo-Zähler der Intensität „Voll“; M PLUS Rounded 1c und Schriften je Schriftsystem wie Noto Naskh Arabic. Bis dahin zeichnet das System arabische Zeichen.
- Knopf für den Export in der App.

## Folgen

- An einem Tag ohne fällige und ohne neue Karten bleibt die tägliche Quest offen, weil das Ziel eine Bewertung verlangt; in der Liste steht sie danach als überfällig, bis wieder gelernt wird.
- Die zweite Richtung eines Eintrags kommt frühestens am nächsten Tag.
- Der Kartenzustand wird bei jeder Änderung aus allen Bewertungen gerechnet. Bei sehr großen Stapeln kostet das Zeit; dann kann `card_states` als lokaler Zwischenspeicher dienen.
- Eine geänderte Ziel-Behaltensquote gilt sofort für alle künftigen Abstände.
- Eintippen kennt nur die Antwortfelder der Vorlage; Synonyme stehen als Varianten im Feld, etwa „comer, almorzar“.
- Ein gelöschter Eintrag nimmt seine Karten auf allen Geräten mit; Bewertungen und XP bleiben.

## Im Code und geprüft durch

- `packages/lenses/src/lenses/language/` (Schemas, Vorlagen, Formular, Schnellerfassung) und `packages/lenses/src/quests.ts`, geprüft durch `packages/lenses/test/language.test.ts`.
- `packages/srs/src/session.ts`, `answers.ts` und `schedule.ts`, geprüft durch `packages/srs/test/session.test.ts`.
- `contracts/schemas/vocab.template.v1.schema.json` und `vocab.entry.v1.schema.json` mit Fixtures; `contracts/openapi/shinka-api.yaml`.
- `db/migrations/V3__language_module.sql`, geprüft durch `db/tests/v3_language.sql`; `sync/sync-config.yaml`, `infra/powersync/source-setup.sql` und `packages/sync/src/tables.ts`, geprüft durch `packages/sync/test/`.
- Server: `PayloadTarget`, `VocabularyExport` und `VocabularyCsvReader` in `shinka-domain`, `JdbcVocabularyCsv` in `shinka-persistence`, `AccountController` in `shinka-app`; geprüft durch `UploadProcessorTest`, `PostgresAccountsTest` und `AccountApiTest`.
- App: `apps/app/src/languages/` (Daten, Tagesplan, Karten, Formular), `apps/app/src/lenses/language/language-lens.tsx`, `apps/app/app/languages/`, dazu Schnellerfassung, Befehlspalette, Quest-Screen und Details; geprüft durch `apps/app/test/language.test.ts`, `e2e/language.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
