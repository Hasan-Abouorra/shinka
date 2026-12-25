-- Prüft die Zusagen von V11 (Kaltstart mit Onboarding, ADR 0041) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v11_onboarding.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe01');
INSERT INTO profiles (id, user_id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe01', '0193a5b0-7c00-7000-8000-00000000fe01');

-- 1. Ein neues Profil hat keine Antwort; „done“, „later“ und der Weg zurück gehen.
DO $$
BEGIN
    ASSERT (SELECT onboarding IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Ein neues Profil hat schon eine Antwort zum Kaltstart';
    UPDATE profiles SET onboarding = 'later' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    UPDATE profiles SET onboarding = 'done' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT onboarding = 'done' FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'), 'Die Antwort hält nicht';
    UPDATE profiles SET onboarding = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT onboarding IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'), 'Zurück geht nicht';
END $$;

-- 2. Andere Werte lehnt die Datenbank ab.
DO $$
DECLARE
    candidate text;
BEGIN
    FOREACH candidate IN ARRAY ARRAY['skipped', 'Done', '', 'true'] LOOP
        BEGIN
            UPDATE profiles SET onboarding = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
            RAISE EXCEPTION 'Angenommen: onboarding = %', candidate;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 3. Die Antwort steht getrennt von den Einstellungen, die das Einrichten mitschreibt.
DO $$
BEGIN
    UPDATE profiles SET onboarding = 'done', weekly_target = 4, intensity = 'full', world = 'asa'
    WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    UPDATE profiles SET intensity = 'subtle' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT onboarding = 'done' AND weekly_target = 4 AND world = 'asa'
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Die Antwort hängt an einer anderen Einstellung';
END $$;

ROLLBACK;
