# 0007 Konten und Stores: ohne Passwort, löschbar, exportierbar

- Status: angenommen am 8. Dezember 2026 als E7
- Grundlage: Konzeptdokument, Abschnitt „Architektur“, Sicherheit und Datenschutz

## Entscheidung

- Anmeldung ohne Passwort mit Apple, Google oder E-Mail-Code. Weil Google angeboten wird, verlangt Apple-Richtlinie 4.8 eine gleichwertige datensparsame Option; „Mit Apple anmelden“ erfüllt das.
- Konto löschen im Profil der App und über eine Webseite. Apple verlangt die Löschung in der App (Richtlinie 5.1.1(v)), Google Play zusätzlich einen Weblink. Gelöscht werden das Konto und alle zugehörigen Daten.
- Datenexport jederzeit aus dem Profil: alle eigenen Daten als JSON, Vokabeln als CSV.

## Im Code

- OpenAPI: `GET /v1/account/export` und `DELETE /v1/account`
- `users.status` und `users.deletion_requested_at` für eine Löschanfrage
- Alle Tabellen hängen mit `ON DELETE CASCADE` am Konto; `db/tests/v1_invariants.sql` prüft, dass eine Löschung alle eigenen und keine fremden Daten entfernt
- Seit Roadmap-Schritt 2 umgesetzt, mit Kontolöschung über die Wartungsaufgabe (ADR 0017). Vokabeln als CSV folgen mit den Vokabeltabellen; die Webseite zur Löschung folgt mit dem Store-Start
