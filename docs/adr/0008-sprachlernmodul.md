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

## Umsetzung von FSRS

- Eigenes Paket `@shinka/srs`, weil der Domänenkern ohne Abhängigkeiten bleibt (ADR 0010). Es kennt nur den Kern und ts-fsrs.
- ts-fsrs 5.4.2 mit MIT-Lizenz. Version 6 verlangt Node.js 24, das Repository läuft auf Node.js 22; der Wechsel kommt mit dem Umstieg auf Node.js 24.
- `scheduleCard` berechnet den Zustand einer Karte aus allen ihren Bewertungen in fester Reihenfolge (Zeitpunkt, dann ID) und übergeht doppelt eingetroffene Zeilen. Das Ergebnis hängt nur von der Menge der Bewertungen ab.
- Zufällige Streuung der Abstände (Fuzz) bleibt aus. Ihr Startwert hängt an Gleitkommazahlen, die verschiedene JavaScript-Engines im letzten Bit unterschiedlich berechnen können; Telefon und Web würden sonst andere Termine zeigen. Ein Test stellt sicher, dass kein Zufall benutzt wird.
- Standard der Ziel-Behaltensquote ist 90 %; erlaubt sind 70 bis 97 %.
- Eintippen wird wie im Konzept bewertet: richtig als Gut, Tippfehler als Schwer, falsch als Nochmal.

## Stand

- Konfliktregeln für die Sprachtabellen stehen im Kern, das Schema der Sprach-Lens und ihres Ereignisses in `packages/lenses/src/lenses/language`.
- Die Tabellen `languages`, `vocab_templates`, `vocab_entries`, `cards` und `review_logs` kommen mit eigener Migration, wenn das Modul gebaut wird (Roadmap-Schritt 6). Umgesetzt mit E21 (ADR 0024) als Migration V3.
