-- Prüft die Zusagen von V5 (Raster von Home, ADR 0028) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v5_home_layout.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000ff01');

-- 1. Ein neues Profil hat kein eigenes Raster; ein Raster ist ein Objekt, getrennt von den Einstellungen.
DO $$
BEGIN
    INSERT INTO profiles (id, user_id, settings)
    VALUES ('0193a5b0-7c00-7000-8000-00000000ff01', '0193a5b0-7c00-7000-8000-00000000ff01', '{"captureVocabulary": {"hantel": "fitness"}}');
    ASSERT (SELECT home_layout IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ff01'),
        'Ein neues Profil hat schon ein Raster';
    UPDATE profiles SET home_layout = '{"v": 1, "order": ["rhythm", "main"], "sizes": {"main": 3}, "hidden": ["levels"]}'
    WHERE id = '0193a5b0-7c00-7000-8000-00000000ff01';
    ASSERT (SELECT home_layout -> 'hidden' = '["levels"]'::jsonb AND settings ? 'captureVocabulary'
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ff01'),
        'Raster und Einstellungen stehen nicht getrennt';
END $$;

-- 2. Ein Raster als Liste, Text oder Zahl lehnt die Datenbank ab.
DO $$
DECLARE
    value text;
BEGIN
    FOREACH value IN ARRAY ARRAY['["main"]', '"main"', '3'] LOOP
        BEGIN
            UPDATE profiles SET home_layout = value::jsonb WHERE id = '0193a5b0-7c00-7000-8000-00000000ff01';
            RAISE EXCEPTION 'Raster % wurde gespeichert', value;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 3. Zurück zum mitgebrachten Raster geht mit NULL.
DO $$
BEGIN
    UPDATE profiles SET home_layout = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000ff01';
    ASSERT (SELECT home_layout IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ff01'),
        'Das Raster lässt sich nicht zurücksetzen';
END $$;

ROLLBACK;
