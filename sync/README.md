# Sync Streams

Hier liegen ab Roadmap-Schritt 3 die Sync Streams für PowerSync. Sie sind versioniert und werden mit der App ausgerollt (ADR 0001, ADR 0003).

Was dann gilt:

- Jedes Gerät erhält nur Zeilen mit der eigenen `user_id` (ADR 0005).
- Wie jede Tabelle synchronisiert wird, steht in `contracts/generated/sync-policies.properties`. Tabellen mit `local-only`, etwa der FSRS-Kartenzustand, werden nie verteilt.
- Das Sync-Token stellt die eigene API aus, höchstens 60 Minuten gültig (ADR 0002).
- Vor der Anbindung werden Kosten und Lizenz von PowerSync geprüft und in ADR 0003 festgehalten.
