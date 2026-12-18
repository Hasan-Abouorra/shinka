# 0005 Datenmodell, Ereignisse und Konfliktregeln

- Status: angenommen am 8. Dezember 2026 als E5, mit Auflage R1
- Grundlage: Konzeptdokument, Abschnitt „Architektur“, Datenmodell und Konfliktregeln

## Entscheidung

1. Jede Zeile trägt `user_id`. IDs sind UUIDv7 und entstehen auf dem Gerät. Der Server nimmt nur Version 7 an und lehnt Zeilen fremder Konten ab.
2. Fortschritt entsteht nur aus Ereignissen. Ereignisse werden nur angehängt; eine bereits bekannte Ereignis-ID ändert nichts.
3. Darf eine Aktion fachlich nur einmal zählen, trägt ihr Ereignis einen fachlichen Schlüssel aus einer festen Vorlage, etwa `quest.completed:{questId}:{occurrence}`. Der Server berechnet den Schlüssel selbst nach und vergleicht ihn mit dem des Geräts. Kartenbewertungen und Fokus-Sessions haben bewusst keinen Schlüssel: Jede zählt für sich.
4. Die Konfliktregel hängt von der Tabelle ab:
   - `fields-lww`: einfache Felder, je Feld gewinnt die letzte Änderung nach Stempel; PATCH überträgt nur geänderte Felder (verfeinert durch ADR 0011)
   - `append-only`: Ereignisse und Bewertungen, nie geändert
   - `server-managed`: Konten, Identitäten und abgelehnte Operationen schreibt nur der Server
   - `local-only`: berechnete Zustände wie der FSRS-Kartenzustand verlassen das Gerät nie
5. Abgeleitete Werte wie XP, Stufen, Serien und Kartenzustände werden nie synchronisiert. Jedes Gerät berechnet sie aus den Ereignissen in fester Reihenfolge: Zeitpunkt, dann ID.
6. Eine Löschung gewinnt gegen spätere Feldänderungen und hinterlässt einen Löschvermerk (ADR 0015). Ereignisse bleiben als Verlauf erhalten.
7. Abgelehnte Operationen landen in `upload_errors` und blockieren die Upload-Queue nicht.
8. Welche Lenses und Elementarten es gibt, steht nur im Lens-Katalog (ADR 0010). Die Datenbank prüft lediglich die Form der Namen, damit eine neue Lens keine Migration braucht.
9. Verweise zwischen Zeilen laufen über `(id, user_id)`. Eine Zeile kann deshalb nie auf die Zeile eines anderen Kontos zeigen, auch wenn deren ID bekannt ist.
10. Art und Nutzlast gehören zusammen: Eine neue Quest bringt beide mit, und ein PATCH ändert `lens` oder `kind` nur zusammen mit passender Nutzlast. Seit ADR 0011 ist das die Feldgruppe `payload`.
11. Fachliche Schlüssel bestehen nur aus Textfeldern, weil Java und JavaScript Zahlen verschieden schreiben.

## Im Code und geprüft durch

- `packages/core/src/events.ts`, `sync-policy.ts`, `xp.ts` mit Vitest-Tests
- `contracts/generated/*.properties`: Konfliktregeln, Upload-Protokoll und Schlüsselvorlagen als Dateien für Java
- `apps/api/shinka-domain`: `UploadProcessor` mit `UploadProcessorTest`, `DedupKeysTest` und `ContractAlignmentTest`
- `db/migrations/V1__initial_schema.sql`: eindeutiger Index auf `(user_id, dedup_key)`, Trigger gegen Änderungen an Ereignissen
- `db/tests/v1_invariants.sql`: doppelte ID, belegter Schlüssel, Unveränderlichkeit, Versionsspalte, keine Verweise auf fremde Konten, Kontolöschung
- Konflikte nach langer Offline-Zeit: ADR 0011. Löschvermerke: ADR 0015.
