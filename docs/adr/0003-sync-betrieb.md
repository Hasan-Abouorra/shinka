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
| 18. Dezember 2026 | vor Roadmap-Schritt 3, Anbindung von PowerSync | Cloud Free: 0 $ im Monat, bis 2 GB übertragene Daten, 500 MB gespeicherte Daten, 50 gleichzeitige Verbindungen und 2 Instanzen. Pro: ab 49 $ im Monat, 30 GB übertragene Daten inklusive, danach 1 $ je GB; 1.000 Clients inklusive, je weitere 1.000 30 $; höchstens 3.000 gleichzeitig. Team: ab 599 $ im Monat. Open Edition: kostenlos, Betrieb auf eigene Kosten | Client-SDKs: Apache 2.0. Service der Open Edition: Die Lizenzseite von PowerSync nennt die Functional Source License (FSL), die Nutzung und Änderung auch kommerziell erlaubt, außer für ein Konkurrenzangebot. Das Repository des Service und seine npm-Pakete tragen dagegen am 17. Dezember 2026 die Apache-2.0-Lizenz. Beide erlauben unsere Nutzung; vor einem Selbstbetrieb klären wir, welche gilt. Cloud: Commercial License & Services Agreement mit Cloud Terms und Acceptable Use Policy, ein DPA ist verfügbar | Entwicklung und automatische Tests laufen mit der Open Edition in Docker, ohne Kosten und ohne Konto. Für den Betrieb bleibt es bei der Cloud in der EU; zum Start genügt Free, Pro erst mit echter Nutzung. Ein Cloud-Konto gibt es noch nicht |

## Folgen

- Die App spricht mit PowerSync nur über dessen Client und schreibt nur über die eigene API. Ein Betriebswechsel ändert weder Fachlogik noch Datenmodell.
- Sync Streams liegen versioniert in `sync/` und werden mit ausgerollt.

## Quellen der Prüfung vom 18. Dezember 2026

- Preise: https://powersync.com/pricing und https://docs.powersync.com/resources/usage-and-billing/usage-and-billing-faq
- Lizenzen: https://powersync.com/legal, https://www.powersync.com/open-source und die Datei `LICENSE` in https://github.com/powersync-ja/powersync-service (Commit `f5ab397` vom 17. Dezember 2026)
- Selbstbetrieb: https://docs.powersync.com/intro/self-hosting (die Open Edition gilt dort noch als Beta)
