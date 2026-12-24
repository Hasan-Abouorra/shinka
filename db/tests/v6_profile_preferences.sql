-- Prüft die Zusagen von V6 (Einstellungen im Profil, ADR 0030) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v6_profile_preferences.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000ff02');

-- 1. Ein neues Profil hat keine eigenen Einstellungen; jede steht in ihrer Spalte, getrennt von settings.
DO $$
BEGIN
    INSERT INTO profiles (id, user_id, settings)
    VALUES ('0193a5b0-7c00-7000-8000-00000000ff02', '0193a5b0-7c00-7000-8000-00000000ff02', '{"captureVocabulary": {"hantel": "fitness"}}');
    ASSERT (SELECT world IS NULL AND intensity IS NULL AND weekly_target IS NULL
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ff02'),
        'Ein neues Profil hat schon Einstellungen';
    UPDATE profiles SET world = 'asa', intensity = 'off', weekly_target = 3
    WHERE id = '0193a5b0-7c00-7000-8000-00000000ff02';
    ASSERT (SELECT world = 'asa' AND intensity = 'off' AND weekly_target = 3 AND settings ? 'captureVocabulary'
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ff02'),
        'Einstellungen und settings stehen nicht getrennt';
END $$;

-- 2. Unbekannte Welten und Stufen sowie Wochenziele außerhalb von 1 bis 7 lehnt die Datenbank ab.
DO $$
DECLARE
    statement text;
BEGIN
    FOREACH statement IN ARRAY ARRAY[
        'UPDATE profiles SET world = ''nacht''',
        'UPDATE profiles SET world = ''Yoru''',
        'UPDATE profiles SET intensity = ''voll''',
        'UPDATE profiles SET weekly_target = 0',
        'UPDATE profiles SET weekly_target = 8'
    ] LOOP
        BEGIN
            EXECUTE statement || ' WHERE id = ''0193a5b0-7c00-7000-8000-00000000ff02''';
            RAISE EXCEPTION 'Angenommen: %', statement;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 3. Zurück zum Standard geht mit NULL.
DO $$
BEGIN
    UPDATE profiles SET world = NULL, intensity = NULL, weekly_target = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000ff02';
    ASSERT (SELECT world IS NULL AND intensity IS NULL AND weekly_target IS NULL
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ff02'),
        'Die Einstellungen lassen sich nicht zurücksetzen';
END $$;

ROLLBACK;
