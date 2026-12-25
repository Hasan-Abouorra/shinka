-- Prüft die Zusagen von V8 (XP in Meldungen, ADR 0036) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v8_xp_toasts.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe01');
INSERT INTO profiles (id, user_id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe01', '0193a5b0-7c00-7000-8000-00000000fe01');

-- 1. Ein neues Profil hat keinen eigenen Wert (NULL heißt aus); an, aus und zurück zum Standard gehen.
DO $$
BEGIN
    ASSERT (SELECT xp_toasts IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Ein neues Profil zeigt XP in Meldungen schon an oder aus';
    UPDATE profiles SET xp_toasts = true WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT xp_toasts FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'), 'Einschalten hält nicht';
    UPDATE profiles SET xp_toasts = false WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT NOT xp_toasts FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'), 'Ausschalten hält nicht';
    UPDATE profiles SET xp_toasts = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT xp_toasts IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'Zurück zum Standard geht nicht';
END $$;

-- 2. Die Spalte ist ein Wahrheitswert: Text, der keiner ist, lehnt die Datenbank ab.
DO $$
BEGIN
    BEGIN
        EXECUTE 'UPDATE profiles SET xp_toasts = ''vielleicht'' WHERE id = ''0193a5b0-7c00-7000-8000-00000000fe01''';
        RAISE EXCEPTION 'Angenommen: xp_toasts = vielleicht';
    EXCEPTION WHEN invalid_text_representation THEN
        NULL;
    END;
END $$;

-- 3. Die Einstellung steht getrennt von settings und den Einstellungen aus V6.
DO $$
BEGIN
    UPDATE profiles SET xp_toasts = true, intensity = 'subtle', settings = '{"captureVocabulary": {}}'
    WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    UPDATE profiles SET intensity = 'full' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01';
    ASSERT (SELECT xp_toasts AND intensity = 'full' AND settings ? 'captureVocabulary'
            FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000fe01'),
        'XP in Meldungen hängt an einer anderen Einstellung';
END $$;

ROLLBACK;
