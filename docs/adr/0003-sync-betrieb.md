# 0003 Sync-Betrieb: PowerSync Cloud in der EU, später selbst betrieben

- Status: angenommen am 8. Dezember 2026 als E3, mit Auflage
- Grundlage: Konzeptdokument, Abschnitte „Warum Variante C“, „Exit-Strategie“ und „Datenverarbeitung“

## Kontext

PowerSync gibt es als Cloud-Dienst und als Open Edition zum Selbstbetrieb. Die Cloud spart Betriebsaufwand, der Selbstbetrieb gibt mehr Kontrolle über Kosten und Daten.

## Entscheidung

Der Start erfolgt mit PowerSync Cloud in der EU-Region. Zur selbst betriebenen Open Edition wird gewechselt, sobald Kosten, Kontrolle oder Datenschutz es rechtfertigen.

## Auflage

Vor jedem Tarif- oder Betriebswechsel werden die tatsächlichen Kosten und die dann geltenden Lizenzbedingungen geprüft und unten festgehalten. Preis- und Lizenzangaben im Konzept gelten nur als Stand ihrer Quelle.

| Datum | Anlass | Kosten | Lizenz | Ergebnis |
| --- | --- | --- | --- | --- |
| offen | vor Roadmap-Schritt 3, Anbindung von PowerSync | zu prüfen | zu prüfen | offen |

## Folgen

- Die App spricht mit PowerSync nur über dessen Client und schreibt nur über die eigene API. Ein Betriebswechsel ändert weder Fachlogik noch Datenmodell.
- Sync Streams liegen versioniert in `sync/` und werden mit ausgerollt.
