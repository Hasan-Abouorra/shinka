# 0004 Hosting und Datenverarbeitung

- Status: angenommen am 8. Dezember 2026 als E4, mit Auflage R3
- Grundlage: Konzeptdokument, Abschnitt „Datenverarbeitung“

## Entscheidung

Alle Dienste laufen mit EU-Standort und jeweils mit Auftragsverarbeitungsvertrag.

## Auflage R3

Welche Daten wo verarbeitet und gespeichert werden, einschließlich Anmeldedienst, Unterauftragnehmern, Monitoring und möglicher Drittlandübermittlungen, steht im Abschnitt „Datenverarbeitung“ des Konzeptdokuments. Diese Tabelle ist maßgeblich. Jeder neue Dienst, der personenbezogene Daten verarbeitet, kommt dort hinein, bevor er live geht.

EU-Hosting gilt nicht automatisch als DSGVO-konform. Supabase, PowerSync, Apple, Google und Expo haben Bezug zu Drittländern. Vor dem Store-Start liegen Auftragsverarbeitungsverträge, Transferprüfungen, Verarbeitungsverzeichnis, Löschfristen für Logs und Backups sowie die Datenschutzerklärung vor.

## Was der Code schon sicherstellt

- Die API veröffentlicht als Actuator-Endpunkt nur den Health-Check.
- Die App enthält keine Werbe- oder Tracking-SDKs.
- Eine Kontolöschung entfernt alle Zeilen des Kontos; `db/tests/v1_invariants.sql` prüft das gegen PostgreSQL.

## Offen für Roadmap-Schritt 2

- Logs ohne Inhalte von Nutzlasten, IP-Adressen mit festgelegter Löschfrist
- Frist der Backups festlegen; Protokolle mit Löschquittungen bleiben mindestens so lange, damit sich Löschungen nach dem Zurückspielen eines Backups wiederholen lassen (ADR 0017)
- Auswahl der Hoster für API und PostgreSQL sowie der Anbieter für E-Mail-Codes und Absturzberichte

## Daten auf dem Gerät

Wie die App Daten auf dem Gerät verschlüsselt, beim Abmelden löscht und aus Logs heraushält, regelt ADR 0012.
