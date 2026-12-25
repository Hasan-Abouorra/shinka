-- Prüft die Zusagen von V10 (Belohnungen aus Kampagnen, ADR 0040) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v10_rewards.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe01');
INSERT INTO profiles (id, user_id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe01', '0193a5b0-7c00-7000-8000-00000000fe01');

-- 1. Ein neues Profil hat keine Wahl (NULL heißt „Automatisch“ und kein Lichtmotiv); jeder Schlüssel und der Weg
--    zurück zum Standard gehen.
DO $$
DECLARE
    candidate text;
BEGIN
    ASSERT (SELECT title_key IS NULL AND light_key IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Ein neues Profil hat schon einen Titel oder ein Lichtmotiv';
    FOREACH candidate IN ARRAY ARRAY['steady', 'DEV', 'FIT', 'LNG', 'KNW', 'GRW'] LOOP
        UPDATE profiles SET title_key = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    END LOOP;
    FOREACH candidate IN ARRAY ARRAY['DEV', 'FIT', 'LNG', 'KNW', 'GRW'] LOOP
        UPDATE profiles SET light_key = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    END LOOP;
    ASSERT (SELECT title_key = 'GRW' AND light_key = 'GRW' FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Die Wahl hält nicht';
    UPDATE profiles SET title_key = NULL, light_key = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT title_key IS NULL AND light_key IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Zurück zum Standard geht nicht';
END $$;

-- 2. Unbekannte Schlüssel lehnt die Datenbank ab, auch kleingeschriebene Bereiche und „steady“ als Lichtmotiv.
DO $$
DECLARE
    candidate text;
BEGIN
    FOREACH candidate IN ARRAY ARRAY['dev', 'Baumeister', '', 'automatic', 'none'] LOOP
        BEGIN
            UPDATE profiles SET title_key = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
            RAISE EXCEPTION 'Angenommen: title_key = %', candidate;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
    FOREACH candidate IN ARRAY ARRAY['steady', 'fit', '', 'none', 'gold'] LOOP
        BEGIN
            UPDATE profiles SET light_key = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
            RAISE EXCEPTION 'Angenommen: light_key = %', candidate;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 3. Titel und Lichtmotiv stehen getrennt voneinander und von den Einstellungen aus V6 und V8.
DO $$
BEGIN
    UPDATE profiles SET title_key = 'FIT', light_key = 'LNG', intensity = 'subtle', xp_toasts = true
    WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    UPDATE profiles SET light_key = 'DEV' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT title_key = 'FIT' AND light_key = 'DEV' AND intensity = 'subtle' AND xp_toasts
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Titel oder Lichtmotiv hängen an einer anderen Einstellung';
END $$;

ROLLBACK;
