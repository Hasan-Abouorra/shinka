-- Prüft die Zusagen von V2 gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v2_board.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000cccc');

-- 1. Jeder Status des Boards und `archived` lassen sich speichern.
DO $$
DECLARE status_value text;
BEGIN
    FOREACH status_value IN ARRAY ARRAY['open', 'active', 'review', 'done', 'archived'] LOOP
        INSERT INTO quests (id, user_id, title, lens, status, payload, payload_version)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000cccc', 'Status ' || status_value, 'general',
                status_value, '{"v": 1}', 1);
    END LOOP;
    ASSERT (SELECT count(*) FROM quests WHERE user_id = '0193a5b0-7c00-7000-8000-00000000cccc') = 5,
        'Nicht jeder Status des Boards ließ sich speichern';
END $$;

-- 2. Eine Quest wandert durch alle Spalten.
DO $$
BEGIN
    UPDATE quests SET status = 'active' WHERE title = 'Status open' AND user_id = '0193a5b0-7c00-7000-8000-00000000cccc';
    UPDATE quests SET status = 'review' WHERE title = 'Status open' AND user_id = '0193a5b0-7c00-7000-8000-00000000cccc';
    UPDATE quests SET status = 'done' WHERE title = 'Status open' AND user_id = '0193a5b0-7c00-7000-8000-00000000cccc';
    ASSERT (SELECT status FROM quests WHERE title = 'Status open' AND user_id = '0193a5b0-7c00-7000-8000-00000000cccc') = 'done',
        'Die Quest kam nicht durch alle Spalten';
END $$;

-- 3. Andere Werte lehnt die Datenbank weiter ab.
DO $$
BEGIN
    BEGIN
        INSERT INTO quests (id, user_id, title, lens, status, payload, payload_version)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000cccc', 'Falsch', 'general', 'doing', '{"v": 1}', 1);
        RAISE EXCEPTION 'Unbekannter Status wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    BEGIN
        UPDATE quests SET status = 'Active' WHERE title = 'Status review' AND user_id = '0193a5b0-7c00-7000-8000-00000000cccc';
        RAISE EXCEPTION 'Status mit Großbuchstaben wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END $$;

ROLLBACK;
