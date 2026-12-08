# 0014 Fälligkeit: ganztägige Aufgabe oder Termin mit Zeitzone

- Status: angenommen am 8. Dezember 2026 als E12
- Grundlage: Bestandsaufnahme, Abschnitt 8, Punkt 4

## Entscheidung

1. Quests unterscheiden ganztägige Aufgaben und Termine:
   - ganztägig: nur `due_on` (Kalendertag)
   - Termin: `due_at` (Zeitpunkt, in PostgreSQL `timestamptz`) und `due_tz` (IANA-Zone wie `Europe/Berlin`); `due_on` ist dann der Tag des Termins in dieser Zone, damit Tagesansichten beide Arten gleich abfragen
2. Die Zone wird gespeichert, nicht nur ein Offset: Wiederkehrende Termine und Erinnerungen brauchen die Regeln der Sommerzeit. Offsets wie `+01:00` gelten nicht.
3. Fällt eine Uhrzeit in die Lücke beim Umstellen auf Sommerzeit, gilt die spätere Uhrzeit (02:30 wird 03:30); gibt es sie beim Zurückstellen zweimal, gilt die frühere. Das entspricht `compatible` in Temporal.
4. Die drei Felder bilden die Feldgruppe `due` und ändern sich nur gemeinsam (ADR 0011).
5. Die Typerkennung liefert Tag und Uhrzeit; die App macht daraus mit der Zeitzone des Profils eine ganztägige Aufgabe oder einen Termin (`dueOf`).

## Folgen

- Kalender, Erinnerungen und Push-Mitteilungen rechnen später mit `due_at` und `due_tz`. Text in Mitteilungen fällt unter ADR 0012.
- Missionen behalten nur `due_on` als Frist.

## Im Code und geprüft durch

- `packages/core/src/due.ts` mit Tests für Winter- und Sommerzeit, Tagesgrenze, Lücke und doppelte Stunde
- `packages/lenses/test/capture.test.ts`: von der Eingabe zum Termin
- `db/migrations/V1__initial_schema.sql`: Prüfungen `quests_due_shape` und `quests_due_zone`, Funktion `is_time_zone`; `db/tests/v1_sync.sql` mit sechs ungültigen Fällen
