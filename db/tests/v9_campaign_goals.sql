-- Prüft die Zusagen von V9 (Ziele der Kampagnen, ADR 0038) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v9_campaign_goals.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000fe11');
INSERT INTO campaigns (id, user_id, title, stat)
VALUES ('0193a5b0-7c00-7000-8000-00000000fe12', '0193a5b0-7c00-7000-8000-00000000fe11', '100 kg Bankdrücken', 'FIT');

-- 1. Eine neue Kampagne hat kein Ziel und ist aktiv; jede Art von Ziel und NULL lassen sich setzen.
DO $$
DECLARE
    candidate jsonb;
BEGIN
    ASSERT (SELECT goal IS NULL AND status = 'active' FROM campaigns WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12'),
        'Eine neue Kampagne hat schon ein Ziel oder ist nicht aktiv';
    FOREACH candidate IN ARRAY ARRAY[
        '{"v": 1, "kind": "weight", "exercise": "Bankdrücken", "start": 60, "target": 100}',
        '{"v": 1, "kind": "weight", "exercise": "Kniebeugen", "start": 0, "target": 142.5}',
        '{"v": 1, "kind": "reps", "exercise": "Klimmzüge", "start": 5, "target": 20}',
        '{"v": 1, "kind": "words", "languageId": "0193a5b0-7c00-7000-8000-00000000fe13", "target": 760}',
        '{"v": 1, "kind": "streak", "weeks": 10}'
    ]::jsonb[] LOOP
        UPDATE campaigns SET goal = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
        ASSERT (SELECT campaigns.goal = candidate FROM campaigns WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12'),
            'Ziel hält nicht: ' || candidate::text;
    END LOOP;
    UPDATE campaigns SET goal = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
    ASSERT (SELECT goal IS NULL FROM campaigns WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12'), 'Ziel entfernen geht nicht';
END $$;

-- 2. Ziele in falscher Form lehnt die Datenbank ab, auch mit fehlenden Schlüsseln.
DO $$
DECLARE
    candidate jsonb;
BEGIN
    FOREACH candidate IN ARRAY ARRAY[
        '[]',
        '"100 kg"',
        '{"v": 2, "kind": "streak", "weeks": 10}',
        '{"kind": "streak", "weeks": 10}',
        '{"v": 1, "kind": "distance", "km": 21}',
        '{"v": 1, "weeks": 10}',
        '{"v": 1, "kind": "streak", "weeks": 10, "extra": true}',
        '{"v": 1, "kind": "streak"}',
        '{"v": 1, "kind": "streak", "weeks": 0}',
        '{"v": 1, "kind": "streak", "weeks": 521}',
        '{"v": 1, "kind": "streak", "weeks": 2.5}',
        '{"v": 1, "kind": "streak", "weeks": "10"}',
        '{"v": 1, "kind": "weight", "exercise": "Bankdrücken", "start": 60}',
        '{"v": 1, "kind": "weight", "exercise": "", "start": 60, "target": 100}',
        '{"v": 1, "kind": "weight", "exercise": "Bankdrücken", "start": 100, "target": 100}',
        '{"v": 1, "kind": "weight", "exercise": "Bankdrücken", "start": -5, "target": 100}',
        '{"v": 1, "kind": "weight", "exercise": "Bankdrücken", "start": 60, "target": 1000.5}',
        '{"v": 1, "kind": "weight", "exercise": "Bankdrücken", "start": "60", "target": 100}',
        '{"v": 1, "kind": "weight", "exercise": 7, "start": 60, "target": 100}',
        '{"v": 1, "kind": "reps", "exercise": "Klimmzüge", "start": 5, "target": 20.5}',
        '{"v": 1, "kind": "reps", "exercise": "Klimmzüge", "start": 20, "target": 10}',
        '{"v": 1, "kind": "words", "languageId": "spanisch", "target": 760}',
        '{"v": 1, "kind": "words", "languageId": "0193a5b0-7c00-7000-8000-00000000fe13", "target": 0}',
        '{"v": 1, "kind": "words", "languageId": "0193a5b0-7c00-7000-8000-00000000fe13"}'
    ]::jsonb[] LOOP
        BEGIN
            UPDATE campaigns SET goal = candidate WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
            RAISE EXCEPTION 'Angenommen: %', candidate::text;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 3. Der Status kennt nur aktiv und abgeschlossen.
DO $$
BEGIN
    UPDATE campaigns SET status = 'done' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
    UPDATE campaigns SET status = 'active' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
    BEGIN
        UPDATE campaigns SET status = 'archived' WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
        RAISE EXCEPTION 'Angenommen: status = archived';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    BEGIN
        UPDATE campaigns SET status = NULL WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
        RAISE EXCEPTION 'Angenommen: status = NULL';
    EXCEPTION WHEN not_null_violation THEN
        NULL;
    END;
END $$;

-- 4. Ziel und Bereich sind getrennte Felder: Ein Ziel, das nicht zum Bereich passt, nimmt die Datenbank an;
--    die App lässt es nicht gelten (ADR 0038, Punkt 3).
DO $$
BEGIN
    UPDATE campaigns SET stat = 'DEV', goal = '{"v": 1, "kind": "streak", "weeks": 10}'
    WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12';
    ASSERT (SELECT stat = 'DEV' AND goal->>'kind' = 'streak' FROM campaigns WHERE id = '0193a5b0-7c00-7000-8000-00000000fe12'),
        'Bereich und Ziel lassen sich nicht getrennt ändern';
END $$;

ROLLBACK;
