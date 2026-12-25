# 0025 Schritt 6, Teil 2: Wissens-Lens mit Quellen, Zeitleiste und Verknüpfungen

- Status: festgelegt am 22. Dezember 2026 für Roadmap-Schritt 6, Teil 2, umgesetzt in Pull Request #9. Die Punkte 1 bis 4 hat Hasan am 22. Dezember 2026 entschieden; die übrigen folgen dem Konzept, dem Prototyp „Lens Wissen“, E5 (ADR 0005), E6 (ADR 0006), E13 (ADR 0015) und E17 bis E21. Punkt 14 ergänzt E19 (ADR 0022, Punkt 15), E20 (ADR 0023, Punkt 12) und E21 (ADR 0024, Punkt 14) für Wissens-Quests; sonst ändert keine Entscheidung hier eine freigegebene. Am 22. Dezember 2026 hat Hasan dieses ADR als E22 freigegeben.
- Grundlage: Konzept, Lens-Tabelle (Wissen: Forschungsfrage, Quellen mit Lesefortschritt, Erkenntnisse mit Zitat, Seite und Tags, Verknüpfungen, Zeitleiste), Gamification (Erkenntnis festhalten: 15 KNW) und Datenmodell (`notes`); Prototyp mit der Lens „Wissen“; E5, E6, E13, E17 bis E21 (ADR 0020 bis 0024)

## Kontext

Teil 1 von Schritt 6 brachte die Sprach-Lens (E21). Teil 2 ist die Wissens-Lens: eine Recherche mit Forschungsfrage, Teilfragen, Quellen und Erkenntnissen. Seit Schritt 1 gab es dafür die Schemas `quest.knowledge.v1`, `item.source.v1` und `item.subquestion.v1`, die Tabelle `notes` und das Ereignis `knowledge.insight_captured` mit 15 KNW. Eine Ansicht gab es nicht; die Details zeigten Quellen nur als Liste „Elemente“, und die Schnellerfassung legte Wissens-Quests ohne Quelle an.

Der Prototyp zeigt oben die Forschungsfrage und die Teilfragen, darunter Erkenntnisse, Quellen und eine Zeitleiste. Er hat Phasen (Sammeln, Lesen, Synthese), XP für beantwortete Teilfragen und fertige Quellen und eine fest eingebaute Zeitleiste; das Konzept nennt dazu Verknüpfungen zwischen Erkenntnissen.

## Entscheidung

### Von Hasan entschieden

1. **Zeitleiste aus eigenen Einträgen.** Jahr, auf Wunsch ein genaueres Datum, und was geschah; Erkenntnisse lassen sich einem Eintrag zuordnen, wie im Prototyp.
2. **XP nur für Erkenntnisse.** Jede festgehaltene Erkenntnis bringt einmal 15 KNW. Teilfragen und Quellen zeigen nur Fortschritt.
3. **Lesefortschritt in Seiten, sonst in Prozent.** Kennt die Quelle ihre Seitenzahl, zählt die App gelesene Seiten; sonst Prozent.
4. **Verknüpfungen mit Teilfragen und Erkenntnissen.** Eine Erkenntnis stützt Teilfragen und verweist auf andere Erkenntnisse; jede Teilfrage zeigt, wie viele Erkenntnisse sie stützen.

### Datenmodell

5. **Migration V4.**
   - `notes` bekommt `tags`, eine JSON-Liste wie bei Quests (Standard leer), und eine Eindeutigkeit auf `(id, user_id)`, auf die Verknüpfungen verweisen.
   - Neue Tabelle `note_links`: eine Verknüpfung je Zeile, von `note_id` zu genau einem Ziel, `target_note_id` (eine andere Erkenntnis) oder `target_item_id` (eine Zeile in `quest_items`, etwa eine Teilfrage oder ein Eintrag der Zeitleiste). Nie auf sich selbst. Alle Fremdschlüssel tragen das Konto, damit kein Verweis über Kontogrenzen geht; verschwindet eine Seite, verschwindet die Verknüpfung mit (`ON DELETE CASCADE`).
   - Eigene Zeilen statt einer Liste in einem Feld: Zwei Geräte, die ohne Netz verknüpfen, ergänzen sich, statt sich zu überschreiben (R1). Eine Eindeutigkeit je Paar gibt es nicht; legen zwei Geräte dieselbe Verknüpfung an, zählt die App sie einmal und entfernt beim Abwählen alle.
   - `note_links` bekommt Löschvermerke und Schutz vor Wiederauferstehung wie die übrigen Tabellen (E13), Konfliktregel Feld für Feld, einen Stream mit dem Filter auf aktive Konten, die Publikation und das Leserecht. Eine Umgebung, die vor V4 eingerichtet wurde, nimmt `note_links` mit `ALTER PUBLICATION` auf (`infra/powersync/source-setup.sql`).
6. **Neue Versionen der Nutzlasten** (E6). Alte Versionen werden beim Lesen hochgestuft.
   - `item.source.v2`: dazu `percentRead` (0 bis 100) und die Art `primary` für Primärquellen wie Gesetze, Urkunden oder Briefe. Version 1 passt unverändert.
   - `item.subquestion.v2`: nur der Text. „Beantwortet“ ist der Haken `done` der Zeile, wie bei Dev-Schritten; so sind Text und Haken getrennte Felder. Version 1 hatte `answered` in der Nutzlast, wurde aber nie angelegt; beim Hochstufen fällt es weg.
   - `item.timeline_entry.v1`: Jahr von −9999 bis 9999 ohne 0, negativ heißt vor Christus; optional ein genaueres Datum als Text bis 40 Zeichen, das in der Anzeige das Jahr ersetzt; was geschah, bis 300 Zeichen.
   - Regeln über mehrere Felder prüft die Domänenlogik (`sourceProblem`): gelesene Seiten nur mit Seitenzahl und höchstens bis zu ihr; mit Seitenzahl kein Prozentwert.
7. **Eine eigene These ist eine Erkenntnis ohne Quelle** (`source_item_id` leer).
8. **Erkenntnisse:** Text bis 10.000 Zeichen wie bisher, Stelle bis 60 Zeichen in der Spalte `page` (etwa „S. 112“ oder „Art. 48“), bis 10 Tags.

### Lens

9. **Kopf.** Die Forschungsfrage steht als Titel in einer Serifenschrift des Systems; antippen ändert sie. Darunter die Teilfragen mit „x von y beantwortet · z % gelesen“ und einem Balken aus Segmenten. Jede Teilfrage lässt sich abhaken (ohne XP), ändern und entfernen und zeigt, wie viele Erkenntnisse sie stützen. Eine entfernte Teilfrage nimmt ihre Verknüpfungen mit.
10. **Erkenntnisse.**
    - Festhalten mit Text, Quelle oder „Eigene These“, Stelle, Tags, gestützten Teilfragen, verknüpften Erkenntnissen und Einträgen der Zeitleiste. Vorgeschlagen ist die Quelle, die du gerade liest; wer eine wählt, behält sie für die nächste Erkenntnis.
    - Die Notiz entsteht vor ihren Verknüpfungen und dem Ereignis, damit der Server sie in dieser Reihenfolge bekommt. Danach „+15 XP Knowledge“; der Dedup-Schlüssel je Notiz verhindert doppelte XP. Seit E33 (ADR 0036) nennt die Meldung XP nur bei „Voll“ oder mit „XP in Meldungen“; sonst lautet sie „Erkenntnis festgehalten.“
    - Jede Karte zeigt Quelle und Stelle oder „Eigene These“, Tags, gestützte Teilfragen, Einträge der Zeitleiste und, aufklappbar, verknüpfte Erkenntnisse in beide Richtungen.
    - Bearbeiten gleicht die Verknüpfungen ab: Neue kommen dazu, abgewählte verschwinden in beide Richtungen. Löschen fragt nach und nimmt die Verknüpfungen mit; die XP bleiben.
    - Die neueste steht oben, sortiert nach der UUIDv7 der Notiz, damit die Reihenfolge auf allen Geräten gleich ist.
11. **Quellen.**
    - Art (Buch, Artikel, Paper, Video, Web, Primärquelle), Titel, Autorin oder Autor, Seitenzahl und Fortschritt.
    - Fortschritt als „228 von 600 Seiten · 38 %“ oder „40 % gelesen“, mit „−“ und „+“ um 10 Seiten oder 5 Prozent; genauer im Formular.
    - „liest du gerade“ trägt die zuletzt geänderte Quelle, die angefangen und nicht fertig ist.
    - Jede Quelle zeigt die Zahl ihrer Erkenntnisse. Eine Quelle mit Erkenntnissen lässt sich nicht entfernen; sonst verlören die Erkenntnisse ihre Herkunft.
12. **Zeitleiste** nach Jahr, bei gleichem Jahr in der Reihenfolge des Anlegens; je Eintrag die Zahl der zugeordneten Erkenntnisse; ändern und entfernen, mit den Verknüpfungen.
13. **Aufteilung.** Unter 600 Pixel Breite stehen Erkenntnisse, Quellen und Zeitleiste in Tabs mit ihrer Anzahl, darüber in zwei Spalten: Erkenntnisse links, Quellen und Zeitleiste rechts. Drei Spalten, wie zuerst geplant, bräuchten mehr Platz, als der Detailbereich hat (höchstens 720 Pixel).
14. **Liste und Board.** Die Meta-Zeile einer Wissens-Quest zeigt „2 von 5 Teilfragen · 38 % gelesen“, der Balken auf dem Board die Teilfragen. Der Lesefortschritt ist das Mittel über alle Quellen. Das ergänzt E19, Punkt 15, E20, Punkt 12, und E21, Punkt 14.
15. **Schnellerfassung.** „Buch Clean Code lesen 450 Seiten“ legt mit der Quest die Quelle „Clean Code“ an (Buch, 450 Seiten); die Vorschau zeigt sie als „Quelle“. Die Art kommt aus dem Text (Buch, Artikel, Paper oder Studie, Video); ohne erkannte Art entsteht keine Quelle. Die Forschungsfrage ist zuerst der Titel.

### Prüfung

16. **Tests.**
    - Vitest prüft in `packages/lenses` Fortschritt, Fehlermeldungen, Stepper, Mittelwert und Meta-Zeile, Jahre auch vor Christus, die Sortierung der Zeitleiste, die neuen Schemas samt Hochstufen, die Quelle aus der Schnellerfassung und das Ereignis; in `contracts` die drei neuen Schemas mit Fixtures; in `packages/sync` Streams, Publikation und Spalten. In der App prüft es Lesen, Verknüpfungen ohne Doppelte, „liest du gerade“, die Meta-Zeile, die Formulare und das Schreiben: Reihenfolge beim Festhalten, Abgleich beim Ändern, Löschen in beide Richtungen und die Quelle, die bleibt.
    - JUnit: Upload einer Erkenntnis mit Tags und einer Verknüpfung gegen PostgreSQL, eine abgelehnte Verknüpfung ins Leere und die Löschung samt Löschvermerk.
    - `db/tests/v4_knowledge.sql` prüft die Migration, auch Verweise über Kontogrenzen in alle Richtungen.
    - Der Browser-Test `e2e/knowledge.mjs` prüft mit einem Smartphone und einem Desktop gegen die echten Dienste: Quest samt Quelle aus der Schnellerfassung, Teilfragen ohne XP, Seiten und Prozent, „liest du gerade“, Zeitleiste, Tabs und Spalten, je eine Erkenntnis ohne Netz auf beiden Geräten, Verknüpfungen auf beiden Seiten, die bleibende Quelle, die entfernte Teilfrage samt Löschvermerken beim Server und die gelöschte Erkenntnis, deren XP bleiben.
    - Der Emulator-Ablauf legt eine Recherche aus der Schnellerfassung an, dazu eine Teilfrage, liest zehn Seiten und hält eine Erkenntnis fest. `e2e/android/run.sh` prüft Quelle, Erkenntnis mit Tag, Verknüpfung und Ereignis in PostgreSQL.
    - Geänderte bestehende Tests: `db/tests/v1_sync.sql` zählt zwölf statt elf Tabellen mit Feldstempeln; `packages/sync/test/migration.ts` brach bei `ALTER TABLE … ADD COLUMN` ab und liest es jetzt, eine unbekannte Änderung bricht weiter ab; `AccountData.fillEveryTable` füllt `note_links`, weil der Test der Kontolöschung Zeilen in jeder Tabelle eines Kontos verlangt. Keiner prüft weniger als vorher.

## Nicht in diesem Teil

- Die Phasen Sammeln, Lesen und Synthese aus dem Prototyp.
- XP für beantwortete Teilfragen und fertige Quellen (Punkt 2).
- Markierte Stellen einer Primärquelle als eigenes Feld („Markiert: Art. 48, 53“); bis dahin steht die Stelle an der Erkenntnis.
- Ein Graph der Verknüpfungen über alle Recherchen.
- Shippori Mincho; bis dahin eine Serifenschrift des Systems.
- Lückentext, Hörverständnis, Multiple Choice, Zuordnen und Import aus CSV (Teil 3).

## Folgen

- Fortschritt, Titel und Seitenzahl einer Quelle stehen zusammen in ihrer Nutzlast. Ändern zwei Geräte ohne Netz dieselbe Quelle, gewinnt die spätere Änderung als Ganzes, auch wenn das andere Gerät weiter gelesen hatte.
- „liest du gerade“ folgt jeder Änderung an einer Quelle, auch einem geänderten Titel.
- Eine Verknüpfung zu einer Teilfrage, die ein anderes Gerät inzwischen entfernt hat, lehnt der Server ab und vermerkt sie in `upload_errors`; beim nächsten Abgleich verschwindet sie.
- Eine gelöschte Erkenntnis behält ihre XP; das Ereignis ist Verlauf (E5).
- Eine geänderte Forschungsfrage ändert den Titel der Quest nicht.

## Im Code und geprüft durch

- `packages/lenses/src/lenses/knowledge/` (`items.ts` mit den Schemas, `research.ts` mit den Regeln, Schnellerfassung) und `packages/lenses/src/quests.ts`, geprüft durch `packages/lenses/test/knowledge.test.ts`.
- `contracts/schemas/item.source.v2.schema.json`, `item.subquestion.v2.schema.json` und `item.timeline_entry.v1.schema.json` mit Fixtures.
- `db/migrations/V4__knowledge_lens.sql`, geprüft durch `db/tests/v4_knowledge.sql`; `sync/sync-config.yaml`, `infra/powersync/source-setup.sql` und `packages/sync/src/tables.ts`, geprüft durch `packages/sync/test/`.
- Server: `SyncTables` in `shinka-domain`; geprüft durch `UploadProcessorTest`, `PostgresUploadTest` und `PostgresAccountsTest`.
- App: `apps/app/src/lenses/knowledge/`, dazu Quest-Screen, Details und Schnellerfassung; geprüft durch `apps/app/test/knowledge.test.ts`, `e2e/knowledge.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
