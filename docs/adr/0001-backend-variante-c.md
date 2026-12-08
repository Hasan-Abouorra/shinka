# 0001 Backend: Spring Boot schreibt, PowerSync synchronisiert, PostgreSQL speichert

- Status: angenommen am 8. Dezember 2026 als E1
- Grundlage: Konzeptdokument, Abschnitt „Backend-Entscheidung“

## Kontext

Die App soll ohne Netz voll nutzbar sein, mehrere Geräte synchron halten und später im App Store und bei Google Play erscheinen. Gewünscht sind Flexibilität und kein unnötiger Anbieterzwang. Verglichen wurden drei Varianten: Supabase mit PowerSync, ein eigenes Backend mit eigener Synchronisierung und Spring Boot mit PowerSync.

## Entscheidung

Variante C. Die App liest und schreibt nur in ihre lokale SQLite-Datenbank. Die Upload-Queue schickt Änderungen gebündelt an die Spring Boot API. Die API prüft jede Änderung und schreibt sie in einer Transaktion nach PostgreSQL. PowerSync liest die Datenbank per logischer Replikation und verteilt die Zeilen an die Geräte des Nutzers.

- Spring Boot 4.2 auf Java 25 (LTS), gebaut mit Maven
- PostgreSQL als einzige Quelle der Wahrheit, Migrationen mit Flyway
- PowerSync liest und verteilt nur; geschrieben wird ausschließlich über die API

## Folgen

- Fachliche Prüfungen, Idempotenz und Konten liegen in eigenem Code und bleiben austauschbar.
- Einige Regeln existieren in TypeScript und in Java. Damit sie nicht auseinanderlaufen, erzeugt `@shinka/contracts` sie aus dem TypeScript-Kern als Dateien, und Java-Tests vergleichen ihre eigenen Tabellen damit (ADR 0005, ADR 0006).
- Der Betrieb hat mehr Bausteine. Lokal startet die Datenbank per Docker Compose (`infra/`), die API wird später ein Container-Image.

## Im Code

- `apps/api/shinka-domain`: Verarbeitung der Upload-Queue als reine Fachlogik ohne Framework
- `apps/api/shinka-app`: Spring-Boot-Anwendung mit Sicherheit und Schema-Prüfung
- `db/migrations/V1__initial_schema.sql`: Grundschema; `db/tests/` prüft seine Zusagen
