# 0013 Ritual-Lens für Personal Growth

- Status: angenommen am 8. Dezember 2026 als E11
- Grundlage: Konzeptdokument (Typ Ritual, Stat GRW); Bestandsaufnahme, Abschnitt 8, Punkt 3

## Entscheidung

1. Eine eigenständige, bewusst schlanke Lens `ritual` für Journaling, Meditation, Tagesreflexion, Wochenreviews und persönliche Routinen. Sie zahlt auf GRW ein; damit bekommt jede Stat im MVP eine Lens.
2. Quest-Nutzlast `quest.ritual.v1`: Art des Rituals (`journaling`, `meditation`, `reflection`, `review`, `routine`) und optional geplante Minuten für den Timer.
3. Checklisten über die geteilten Schritte (`step`). Bei wiederkehrenden Ritualen setzt die App die Haken zurück, sobald ein Termin erledigt ist. Umgesetzt mit E20 (ADR 0023, Punkt 13).
4. Zeitmessung ohne neuen Ereignistyp: jede gemessene Einheit als `focus.session_completed`, der erledigte Termin als `quest.completed` mit `effortMinutes`.
5. Optionale Reflexionsfelder als eigene Zeilen, damit zwei Geräte sich ergänzen (R1): Fragen (`item.prompt.v1`) gehören zum Ritual, Antworten (`item.reflection.v1`) zu einem Termin, mit oder ohne Frage.
6. Die Typerkennung erkennt Rituale an eigenen Signalen. Journaling, Meditation, Tagebuch, Routine und Reviews lagen vorher bei „Allgemein“; fünf Beispielsätze erwarten deshalb jetzt Ritual statt Allgemein, bei unveränderter Strenge (direkte Wahl). „Routine“ zählt nur am Wortende, damit „Routineuntersuchung“ allgemein bleibt.

## Folgen

- Kern, Server-Code und Datenbankschema bleiben unverändert; der Server erkennt die Lens an ihren exportierten Schemas (ADR 0010).
- Antworten auf Reflexionsfragen sind persönliche Inhalte und fallen unter ADR 0012.

## Im Code und geprüft durch

- `packages/lenses/src/lenses/ritual/` (Schemas, Signale, Art des Rituals) und Eintrag in `LENS_MODULES`
- `packages/lenses/test/capture-examples.ts`: Gruppe `ritual` mit 18 Sätzen, zwei englische Sätze, ein Schutzbeispiel bei „Allgemein“
- `contracts/schemas/quest.ritual.v1`, `item.prompt.v1`, `item.reflection.v1` mit Beispiel-Nutzlasten in `contracts/fixtures`
- `apps/app/src/lens-views.ts`: Ansicht „Rituale“ in der Farbe `grw`
