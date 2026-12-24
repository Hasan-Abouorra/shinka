-- Roadmap-Schritt 7, Teil 2: Raster von Home (ADR 0028).
-- Reihenfolge, Größen und ausgeblendete Widgets stehen in einer eigenen Spalte des Profils statt in
-- settings: Je Feld gewinnt die letzte Änderung (E9). In settings überschriebe ein Gerät, das ohne Netz
-- ein Wort der Typerkennung lernt, später das Raster, das ein anderes Gerät inzwischen geändert hat.
-- NULL heißt: das Raster, das die App mitbringt.
ALTER TABLE profiles ADD COLUMN home_layout jsonb CHECK (home_layout IS NULL OR jsonb_typeof(home_layout) = 'object');
