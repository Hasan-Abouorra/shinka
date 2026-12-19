# Einrichtung in der Cloud: Supabase und PowerSync

Stand: 19. Dezember 2026. App und API sind vorbereitet (ADR 0019). Diese Schritte brauchen die Konten des Projekts und deshalb Hasan. Alles läuft in der EU (E4).

## 1. Supabase-Projekt für die Anmeldung (E2)

1. **Projekt anlegen.** Ein neues Projekt in der Region Frankfurt (EU) anlegen und den Auftragsverarbeitungsvertrag abschließen (E4).
2. **Schlüssel zum Signieren.** Unter Authentication einen asymmetrischen Schlüssel (ES256) anlegen und aktivieren. Erst dann liefert `https://<projekt>.supabase.co/auth/v1/.well-known/jwks.json` einen Schlüssel. Die API prüft die Zugangstokens damit (ADR 0002).
3. **Eigenen SMTP-Dienst eintragen.** Der eingebaute Versand ist nur zum Ausprobieren gedacht: Er schickt höchstens zwei E-Mails pro Stunde und nur an Adressen aus dem Team des Projekts. Für alle anderen Nutzer unter Authentication bei den E-Mail-Einstellungen einen Versanddienst in der EU eintragen. Danach unter Rate Limits festlegen, wie viele E-Mails pro Stunde hinausgehen dürfen.
4. **Code statt Link.** Die Vorlagen „Magic link“ und „Confirm sign up“ so ändern, dass sie den Code schicken, etwa `<h2>Dein Anmeldecode für SHINKA</h2><p>{{ .Token }}</p>`. Ohne `{{ .Token }}` kommt ein Link an, und die App kann nichts damit anfangen. Standardmäßig lässt sich ein Code höchstens alle 60 Sekunden anfordern und gilt eine Stunde.
5. **Schlüssel für App und API.**
   - Den öffentlichen Schlüssel (`sb_publishable_…`) bekommt die App.
   - Den geheimen Schlüssel (`sb_secret_…`) bekommt nur die API.

## 2. Umgebung der API

| Variable | Wert |
| --- | --- |
| `SHINKA_AUTH_JWKS_URI` | `https://<projekt>.supabase.co/auth/v1/.well-known/jwks.json` |
| `SHINKA_AUTH_ISSUER` | `https://<projekt>.supabase.co/auth/v1` |
| `SHINKA_SUPABASE_SECRET_KEY` | `sb_secret_…` aus Schritt 1.5 |
| `SHINKA_SYNC_AUDIENCE` | Adresse der PowerSync-Instanz aus Schritt 3 |
| `SHINKA_SYNC_ISSUER` | Öffentliche Adresse der API |
| `SHINKA_SYNC_SIGNING_KEY` | Einmal mit `node tools/generate-sync-key.mjs` erzeugen und geheim ablegen |
| `SHINKA_WEB_ORIGINS` | Adresse der Web-App, falls es eine gibt |

## 3. PowerSync Cloud (E3)

1. **Instanz anlegen.** Eine Instanz in der EU-Region anlegen. Für den Anfang reicht der Free-Tarif (ADR 0003).
2. **Quelldatenbank verbinden.**
   - PostgreSQL braucht logische Replikation (`wal_level=logical`) und eine Rolle mit `REPLICATION`.
   - Nach der ersten Migration der API einmal `psql -v replication_role=<rolle> -f infra/powersync/source-setup.sql` ausführen.
3. **Anmeldung der Geräte.** Unter Client Auth die JWKS-Adresse der eigenen API eintragen (`<API>/.well-known/jwks.json`) und als Zielgruppe die Adresse der Instanz.
   - PowerSync prüft die Sync-Tokens der API, nicht die Tokens von Supabase (ADR 0002).
   - Erkennt PowerSync bei einer Supabase-Datenbank Supabase Auth von selbst, muss diese Einstellung aus bleiben.
4. **Sync Streams.** Den Inhalt von `sync/sync-config.yaml` übernehmen und bereitstellen. Die CI prüft diese Datei mit dem Compiler der Version 1.31.1; neuere Versionen der Cloud sollten sie ebenso annehmen.

## 4. Umgebung der App

| Variable | Wert |
| --- | --- |
| `EXPO_PUBLIC_SHINKA_API_URL` | Öffentliche Adresse der API |
| `EXPO_PUBLIC_SHINKA_POWERSYNC_URL` | Adresse der PowerSync-Instanz |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<projekt>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` aus Schritt 1.5 |

`EXPO_PUBLIC_SHINKA_TEST_LOGIN_URL` und `SHINKA_TEST_BUILD` gibt es im Betrieb nie.

## 5. Die App auf dem eigenen Telefon

Wegen SQLCipher und der anderen nativen Module reicht Expo Go nicht mehr. Es braucht einen eigenen Entwicklungsbau:

- **Android:** Mit Android Studio `pnpm --filter @shinka/app exec expo run:android` ausführen.
- **iOS:** Auf einem Mac mit Xcode `pnpm --filter @shinka/app exec expo run:ios` ausführen.
- **Ohne eigenen Rechner zum Bauen:** EAS Build mit einem Expo-Konto.

## 6. Noch offen

- **Betrieb von PostgreSQL und API.** Wo beide laufen, ist noch nicht entschieden (E4 verlangt nur die EU). Das gehört zum Schritt, der die API bereitstellt.
- **Apple und Google.** Die Anmeldung über Apple und Google braucht das Apple Developer Program und einen OAuth-Client in Google Cloud.

## Quellen

- [Supabase: Passwordless email sign-in](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [Supabase: JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys)
- [Supabase: Send emails with custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [PowerSync: Supabase Auth](https://docs.powersync.com/configuration/auth/supabase-auth)
