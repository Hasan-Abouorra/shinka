-- Prüft die Zusagen von V1 gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v1_invariants.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000aaaa'), ('0193a5b0-7c00-7000-8000-00000000bbbb');

-- 1. Ein wiederholter Upload derselben Ereignis-ID ändert nichts.
DO $$
DECLARE inserted integer;
BEGIN
    INSERT INTO events (id, user_id, type, occurred_at, local_day, dedup_key, payload)
    VALUES ('0193a5b0-7c00-7000-8000-000000000e01', '0193a5b0-7c00-7000-8000-00000000aaaa', 'quest.completed',
            '2026-12-08T07:30:00+01:00', '2026-12-08', 'quest.completed:q1:once', '{"v": 1}')
    ON CONFLICT DO NOTHING;
    INSERT INTO events (id, user_id, type, occurred_at, local_day, dedup_key, payload)
    VALUES ('0193a5b0-7c00-7000-8000-000000000e01', '0193a5b0-7c00-7000-8000-00000000aaaa', 'quest.completed',
            '2026-12-08T07:30:00+01:00', '2026-12-08', 'quest.completed:q1:once', '{"v": 1}')
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    ASSERT inserted = 0, 'Doppelte Ereignis-ID wurde erneut gespeichert';
END $$;

-- 2. Ein zweites Ereignis mit demselben fachlichen Schlüssel ändert nichts.
DO $$
DECLARE inserted integer;
BEGIN
    INSERT INTO events (id, user_id, type, occurred_at, local_day, dedup_key, payload)
    VALUES ('0193a5b0-7c00-7000-8000-000000000e02', '0193a5b0-7c00-7000-8000-00000000aaaa', 'quest.completed',
            '2026-12-08T07:31:00+01:00', '2026-12-08', 'quest.completed:q1:once', '{"v": 1}')
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    ASSERT inserted = 0, 'Belegter fachlicher Schlüssel wurde ein zweites Mal gespeichert';
END $$;

-- 3. Derselbe Schlüssel bei einem anderen Nutzer ist erlaubt; Ereignisse ohne Schlüssel zählen einzeln.
DO $$
DECLARE inserted integer;
BEGIN
    INSERT INTO events (id, user_id, type, occurred_at, local_day, dedup_key, payload)
    VALUES ('0193a5b0-7c00-7000-8000-000000000e03', '0193a5b0-7c00-7000-8000-00000000bbbb', 'quest.completed',
            '2026-12-08T07:31:00+01:00', '2026-12-08', 'quest.completed:q1:once', '{"v": 1}'),
           ('0193a5b0-7c00-7000-8000-000000000e04', '0193a5b0-7c00-7000-8000-00000000aaaa', 'language.card_reviewed',
            '2026-12-08T08:00:00+01:00', '2026-12-08', NULL, '{"v": 1}'),
           ('0193a5b0-7c00-7000-8000-000000000e05', '0193a5b0-7c00-7000-8000-00000000aaaa', 'language.card_reviewed',
            '2026-12-08T08:00:30+01:00', '2026-12-08', NULL, '{"v": 1}')
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    ASSERT inserted = 3, 'Erwartet: drei neue Ereignisse';
END $$;

-- 4. Ereignisse lassen sich nicht ändern.
DO $$
BEGIN
    UPDATE events SET local_day = '2026-12-09' WHERE id = '0193a5b0-7c00-7000-8000-000000000e01';
    RAISE EXCEPTION 'Ereignis ließ sich ändern';
EXCEPTION WHEN integrity_constraint_violation THEN
    NULL;
END $$;

-- 5. Die Version der Nutzlast muss zur Spalte passen.
DO $$
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000c01', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Push Day',
            'fitness', '{"v": 2}', 1);
    RAISE EXCEPTION 'Abweichende payload_version wurde angenommen';
EXCEPTION WHEN check_violation THEN
    NULL;
END $$;

-- 6. Keine Zeile zeigt auf die Zeile eines anderen Kontos, auch wenn deren ID bekannt ist.
DO $$
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000c03', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Leg Day',
            'fitness', '{"v": 1}', 1);
    BEGIN
        INSERT INTO quest_items (id, user_id, quest_id, kind, payload, payload_version)
        VALUES ('0193a5b0-7c00-7000-8000-000000000d02', '0193a5b0-7c00-7000-8000-00000000bbbb',
                '0193a5b0-7c00-7000-8000-000000000c03', 'step', '{"v": 1, "title": "Fremd"}', 1);
        RAISE EXCEPTION 'Element durfte an die Quest eines anderen Kontos';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO notes (id, user_id, quest_id, body)
        VALUES ('0193a5b0-7c00-7000-8000-000000000f01', '0193a5b0-7c00-7000-8000-00000000bbbb',
                '0193a5b0-7c00-7000-8000-000000000c03', 'Fremde Notiz');
        RAISE EXCEPTION 'Notiz durfte auf die Quest eines anderen Kontos zeigen';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
END $$;

-- 7. Wird eine Quest gelöscht, verlieren Notizen nur den Verweis; die Notiz und ihr Konto bleiben.
DO $$
DECLARE kept_user uuid;
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000c04', '0193a5b0-7c00-7000-8000-00000000bbbb', 'Kapitel 3',
            'knowledge', '{"v": 1, "researchQuestion": "Was steht in Kapitel 3?"}', 1);
    INSERT INTO notes (id, user_id, quest_id, body)
    VALUES ('0193a5b0-7c00-7000-8000-000000000f02', '0193a5b0-7c00-7000-8000-00000000bbbb',
            '0193a5b0-7c00-7000-8000-000000000c04', 'Erkenntnis');
    DELETE FROM quests WHERE id = '0193a5b0-7c00-7000-8000-000000000c04';
    SELECT user_id INTO kept_user FROM notes WHERE id = '0193a5b0-7c00-7000-8000-000000000f02' AND quest_id IS NULL;
    ASSERT kept_user = '0193a5b0-7c00-7000-8000-00000000bbbb', 'Notiz ging mit der Quest verloren';
END $$;

-- 8. Eine Kontolöschung entfernt alle Daten des Kontos, aber keine fremden.
DO $$
DECLARE remaining integer;
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000c02', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Push Day',
            'fitness', '{"v": 1}', 1);
    INSERT INTO quest_items (id, user_id, quest_id, kind, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d01', '0193a5b0-7c00-7000-8000-00000000aaaa',
            '0193a5b0-7c00-7000-8000-000000000c02', 'set',
            '{"v": 1, "exercise": "Bankdrücken", "reps": 8, "weightKg": 80}', 1);
    DELETE FROM users WHERE id = '0193a5b0-7c00-7000-8000-00000000aaaa';
    SELECT count(*) INTO remaining FROM (
        SELECT user_id FROM events UNION ALL SELECT user_id FROM quests UNION ALL SELECT user_id FROM quest_items
    ) rows WHERE user_id = '0193a5b0-7c00-7000-8000-00000000aaaa';
    ASSERT remaining = 0, 'Nach der Kontolöschung blieben Daten übrig';
    SELECT count(*) INTO remaining FROM events WHERE user_id = '0193a5b0-7c00-7000-8000-00000000bbbb';
    ASSERT remaining = 1, 'Die Löschung hat fremde Daten entfernt';
END $$;

ROLLBACK;

\echo 'V1-Invarianten: alle Prüfungen bestanden'
