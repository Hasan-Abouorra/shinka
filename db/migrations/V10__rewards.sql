-- Roadmap-Schritt 9, Teil 5: Belohnungen aus Kampagnen (ADR 0040).
-- Was freigeschaltet ist, rechnet die App aus abgeschlossenen Kampagnen; gespeichert wird nur die Wahl im Profil.
-- Eigene Spalten wie in V6, damit je Feld die letzte Änderung gewinnt (E9). NULL heißt der Standard: der Titel
-- „Automatisch“ und kein Lichtmotiv. Die Schlüssel sind die Bereiche, beim Titel dazu „steady“ für „Der Beständige“.
ALTER TABLE profiles ADD COLUMN title_key text CHECK (title_key IN ('steady', 'DEV', 'FIT', 'LNG', 'KNW', 'GRW'));
ALTER TABLE profiles ADD COLUMN light_key text CHECK (light_key IN ('DEV', 'FIT', 'LNG', 'KNW', 'GRW'));
