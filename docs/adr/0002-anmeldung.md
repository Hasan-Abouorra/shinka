# 0002 Anmeldung: austauschbarer Anbieter, eigene Nutzer-IDs und Sync-Tokens

- Status: angenommen am 8. Dezember 2026 als E2
- Grundlage: Konzeptdokument, Abschnitte „Anmeldung und Betrieb“ und „Exit-Strategie“

## Kontext

Für Synchronisierung und Stores braucht die App Konten, angemeldet wird ohne Passwort (ADR 0007). Ein späterer Wechsel des Anmeldedienstes darf keinen Umbau der Daten erzwingen.

## Entscheidung

- Supabase Auth ist der Startanbieter für Apple, Google und E-Mail-Code. Die Alternative ist Keycloak im eigenen Betrieb.
- Die API prüft Tokens des Anbieters über dessen öffentliche Schlüssel (JWKS), dazu Aussteller (`iss`) und Zielgruppe (`aud`). Die Werte kommen aus `SHINKA_AUTH_JWKS_URI`, `SHINKA_AUTH_ISSUER` und `SHINKA_AUTH_AUDIENCE` (Standard `authenticated`); das Backend nutzt kein SDK des Anbieters und fragt den Anbieter beim Start nicht ab.
- Die Tabelle `identities` ordnet Anbieter und Kennung (`provider`, `subject`) einer eigenen Nutzer-ID zu. Alle Daten hängen an dieser ID, nie an der Kennung des Anbieters.
- Für PowerSync stellt die API eigene Sync-Tokens aus. Sie gelten höchstens 60 Minuten und sind mit eigenen Schlüsseln signiert, die ein eigenes JWKS veröffentlicht. So lassen sich Schlüssel ohne Ausfall wechseln.

## Folgen

- Ein Anbieterwechsel bedeutet neue Zeilen in `identities`, keinen Datenumbau.
- Die API verwaltet eigene Signaturschlüssel samt Rotation.

## Im Code

- `SecurityConfig`: Jede Anfrage außer dem Health-Check und `/.well-known/jwks.json` braucht ein gültiges Token; die API hält keine Sitzungen. Ein eigener Decoder prüft Signatur (ES256 oder RS256), Ablauf, `iss`, `aud` und `sub` (`SHINKA_AUTH_ALGORITHMS`, Standard `ES256,RS256`). Die Voreinstellung von Spring Boot hätte nur RS256 angenommen und neue Supabase-Projekte abgewiesen.
- `identities` in Migration V1, mit Löschung zusammen mit dem Konto.
- Seit Roadmap-Schritt 2 (ADR 0017): `POST /v1/sync/token` mit `SyncTokenSigner` (ES256, `kid`, standardmäßig 15 Minuten), öffentliche Schlüssel unter `/.well-known/jwks.json`, Schlüsselwechsel über `SHINKA_SYNC_ADDITIONAL_PUBLIC_KEYS`. `AuthenticationTest` prüft fremde Aussteller, Zielgruppen, Schlüssel, abgelaufene Tokens, HS256 und Sync-Tokens als Anmeldung über echtes HTTP.
