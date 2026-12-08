# 0008 Sprachlernmodul: Sprachen als Daten, FSRS auf dem Gerät

- Status: angenommen am 8. Dezember 2026 als E8
- Grundlage: Konzeptdokument, Abschnitt „Sprachlernmodul“

## Entscheidung

- Jede Sprache ist ein Datensatz mit Sprachcode, Schreibrichtung, Ziel und Tagespensum, kein Code. Spanisch, Deutsch, Arabisch und Englisch sind Beispiele, keine feste Liste.
- Vorlagen je Sprache beschreiben Felder und Kartenarten; neue Felder brauchen kein App-Update.
- Wiederholungen plant FSRS offline auf dem Gerät (ts-fsrs).

## Folgen für das Datenmodell

- Bewertungen (`review_logs`) werden nur angehängt.
- Den Kartenzustand berechnet jedes Gerät aus den Bewertungen; er verlässt das Gerät nie (`card_states` ist `local-only`). So können zwei Geräte dieselbe Karte offline bewerten, ohne dass eine Bewertung verloren geht.
- Das Ereignis `language.card_reviewed` hat bewusst keinen fachlichen Schlüssel: Jede Bewertung zählt.

## Stand

- Konfliktregeln für die Sprachtabellen stehen im Kern, das Schema der Sprach-Lens und ihres Ereignisses in `packages/lenses/src/lenses/language`.
- Die Tabellen `languages`, `vocab_templates`, `vocab_entries`, `cards` und `review_logs` kommen mit eigener Migration, wenn das Modul gebaut wird (Roadmap-Schritt 6).
- FSRS samt Tests gehört noch zu Roadmap-Schritt 1 und ist offen.
