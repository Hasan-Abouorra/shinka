-- Prüft Feldstempel, Fälligkeiten und Löschvermerke (E9, E12, E13) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v1_sync.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000aaaa'), ('0193a5b0-7c00-7000-8000-00000000bbbb');

-- 1. Genau die Tabellen mit field_versions haben beide Trigger für Löschvermerke.
DO $$
DECLARE stamped text[]; guarded text[];
BEGIN
    SELECT array_agg(table_name::text ORDER BY table_name) INTO stamped
    FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'field_versions';
    SELECT array_agg(c.relname::text ORDER BY c.relname) INTO guarded
    FROM pg_class c
    WHERE c.relnamespace = current_schema()::regnamespace
      AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = c.relname || '_leave_tombstone')
      AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = c.relname || '_stay_deleted');
    ASSERT stamped = guarded, format('field_versions in %s, Trigger in %s', stamped, guarded);
    -- Sieben aus V1, dazu vier aus V3 (languages, vocab_templates, vocab_entries, cards), eine aus V4 (note_links)
    -- und eine aus V7 (adaptations).
    ASSERT cardinality(stamped) = 13, format('Erwartet: dreizehn Tabellen mit einfachen Feldern, gefunden: %s', stamped);
END $$;

-- 2. Ganztägige Aufgaben und Termine mit Zeitzone, auch über Tagesgrenze und Sommerzeit hinweg.
DO $$
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version, due_on, due_at, due_tz) VALUES
        ('0193a5b0-7c00-7000-8000-000000000c10', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Ganztägig',
         'fitness', '{"v": 1}', 1, '2026-12-24', NULL, NULL),
        ('0193a5b0-7c00-7000-8000-000000000c11', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Termin',
         'fitness', '{"v": 1}', 1, '2026-12-09', '2026-12-09T17:00:00Z', 'Europe/Berlin'),
        ('0193a5b0-7c00-7000-8000-000000000c12', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Nach Mitternacht',
         'fitness', '{"v": 1}', 1, '2026-12-09', '2026-12-08T23:30:00Z', 'Europe/Berlin'),
        ('0193a5b0-7c00-7000-8000-000000000c13', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Sommerzeit',
         'fitness', '{"v": 1}', 1, '2027-03-28', '2027-03-28T01:30:00Z', 'Europe/Berlin');
END $$;

-- 3. Halbe oder widersprüchliche Termine scheitern, ebenso Offsets und unbekannte Zonen.
DO $$
DECLARE bad record; refused integer := 0;
BEGIN
    FOR bad IN SELECT * FROM (VALUES
        ('2026-12-09'::date, '2026-12-09T17:00:00Z'::timestamptz, NULL::text),
        ('2026-12-09', NULL, 'Europe/Berlin'),
        (NULL, '2026-12-09T17:00:00Z', 'Europe/Berlin'),
        ('2026-12-10', '2026-12-09T17:00:00Z', 'Europe/Berlin'),
        ('2026-12-09', '2026-12-09T17:00:00Z', '+01:00'),
        ('2026-12-09', '2026-12-09T17:00:00Z', 'Mars/Phobos')
    ) AS cases (due_on, due_at, due_tz) LOOP
        BEGIN
            INSERT INTO quests (id, user_id, title, lens, payload, payload_version, due_on, due_at, due_tz)
            VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000aaaa', 'Ungültig', 'fitness',
                    '{"v": 1}', 1, bad.due_on, bad.due_at, bad.due_tz);
        EXCEPTION WHEN check_violation THEN
            refused := refused + 1;
        END;
    END LOOP;
    ASSERT refused = 6, format('Erwartet: sechs abgelehnte Termine, abgelehnt: %s', refused);
END $$;

-- 4. Eine Löschung hinterlässt Vermerke, auch für mitgelöschte Schritte. Einfügen gegen einen Vermerk scheitert.
DO $$
DECLARE marks integer;
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000c20', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Release 1.0',
            'dev', '{"v": 1}', 1);
    INSERT INTO quest_items (id, user_id, quest_id, kind, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d20', '0193a5b0-7c00-7000-8000-00000000aaaa',
            '0193a5b0-7c00-7000-8000-000000000c20', 'step', '{"v": 1, "title": "Tests"}', 1);
    DELETE FROM quests WHERE id = '0193a5b0-7c00-7000-8000-000000000c20';
    SELECT count(*) INTO marks FROM tombstones
    WHERE (table_name, row_id) IN (('quests', '0193a5b0-7c00-7000-8000-000000000c20'),
                                   ('quest_items', '0193a5b0-7c00-7000-8000-000000000d20'));
    ASSERT marks = 2, 'Erwartet: Vermerke für die Quest und ihren Schritt';
    BEGIN
        INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
        VALUES ('0193a5b0-7c00-7000-8000-000000000c20', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Release 1.0',
                'dev', '{"v": 1}', 1);
        RAISE EXCEPTION 'Gelöschte Quest ließ sich ohne Wiederherstellung einfügen';
    EXCEPTION WHEN integrity_constraint_violation THEN
        NULL;
    END;
END $$;

-- 5. Ausdrückliche Wiederherstellung: Vermerk entfernen und in derselben Transaktion neu anlegen.
DO $$
BEGIN
    DELETE FROM tombstones
    WHERE table_name = 'quests' AND row_id = '0193a5b0-7c00-7000-8000-000000000c20'
      AND user_id = '0193a5b0-7c00-7000-8000-00000000aaaa';
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000c20', '0193a5b0-7c00-7000-8000-00000000aaaa', 'Release 1.0',
            'dev', '{"v": 1}', 1);
END $$;

-- 6. Geräte melden sich mit Serverzeit; ein abgemeldetes Gerät bleibt abgemeldet.
DO $$
DECLARE drained timestamptz;
BEGIN
    ASSERT touch_device('0193a5b0-7c00-7000-8000-00000000aaaa', '0193a5b0-7c00-7000-8000-00000000d001', 3),
        'Ein neues Gerät sollte aktiv sein';
    SELECT last_drained_at INTO drained FROM device_sync_states WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d001';
    ASSERT drained IS NULL, 'Mit wartenden Uploads ist die Queue nicht leer';
    PERFORM touch_device('0193a5b0-7c00-7000-8000-00000000aaaa', '0193a5b0-7c00-7000-8000-00000000d001', 0);
    SELECT last_drained_at INTO drained FROM device_sync_states WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d001';
    ASSERT drained = now(), 'Eine leere Queue wird mit der Serverzeit vermerkt';
    UPDATE device_sync_states SET revoked_at = now(), revoke_reason = 'signed_out'
    WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d001';
    ASSERT NOT touch_device('0193a5b0-7c00-7000-8000-00000000aaaa', '0193a5b0-7c00-7000-8000-00000000d001', 0),
        'Ein abgemeldetes Gerät wurde wieder aktiv';
END $$;

-- 7. Ein Vermerk verschwindet erst, wenn er alt genug ist und jedes aktive Gerät danach leer gemeldet hat.
DO $$
DECLARE purged integer;
BEGIN
    INSERT INTO tombstones (table_name, row_id, user_id, deleted_at) VALUES
        ('quests', '0193a5b0-7c00-7000-8000-000000000c30', '0193a5b0-7c00-7000-8000-00000000bbbb', now() - interval '10 days'),
        ('quests', '0193a5b0-7c00-7000-8000-000000000c31', '0193a5b0-7c00-7000-8000-00000000bbbb', now() - interval '40 days');
    INSERT INTO device_sync_states (user_id, device_id, last_seen_at, last_drained_at) VALUES
        ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d101', now(), now() - interval '1 day'),
        ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d102',
         now() - interval '50 days', now() - interval '50 days');
    purged := purge_tombstones();
    ASSERT purged = 0, 'Ein Gerät hat seit der Löschung nicht leer gemeldet; kein Vermerk darf verschwinden';
    UPDATE device_sync_states SET revoked_at = now(), revoke_reason = 'removed'
    WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d102';
    purged := purge_tombstones();
    ASSERT purged = 1, format('Erwartet: genau der alte Vermerk verschwindet, verschwunden: %s', purged);
    ASSERT EXISTS (SELECT 1 FROM tombstones WHERE row_id = '0193a5b0-7c00-7000-8000-000000000c30'),
        'Der junge Vermerk verschwand zu früh';
END $$;

-- 8. Geräte ohne Kontakt seit 180 Tagen werden ausgemustert und dürfen danach nichts mehr.
DO $$
DECLARE retired integer;
BEGIN
    INSERT INTO device_sync_states (user_id, device_id, last_seen_at)
    VALUES ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d103', now() - interval '200 days');
    retired := retire_inactive_devices();
    ASSERT retired = 1, format('Erwartet: ein ausgemustertes Gerät, gefunden: %s', retired);
    ASSERT (SELECT revoke_reason FROM device_sync_states WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d103') = 'inactive',
        'Grund der Ausmusterung fehlt';
    ASSERT NOT touch_device('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d103', 0),
        'Ein ausgemustertes Gerät wurde wieder aktiv';
END $$;

-- 9. Das Profil nutzt die ID des Kontos, damit zwei Geräte dieselbe Zeile schreiben.
DO $$
BEGIN
    INSERT INTO profiles (id, user_id) VALUES ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000bbbb');
    BEGIN
        INSERT INTO profiles (id, user_id) VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000aaaa');
        RAISE EXCEPTION 'Ein Profil mit eigener ID wurde angenommen';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END $$;

-- 10. Stempel stehen als JSON-Objekt.
DO $$
BEGIN
    UPDATE quests SET field_versions = '["kein", "objekt"]' WHERE id = '0193a5b0-7c00-7000-8000-000000000c10';
    RAISE EXCEPTION 'field_versions als Liste wurde angenommen';
EXCEPTION WHEN check_violation THEN
    NULL;
END $$;

-- 11. Eine Kontolöschung hinterlässt weder Vermerke noch Gerätezustände.
DO $$
DECLARE remaining integer;
BEGIN
    PERFORM touch_device('0193a5b0-7c00-7000-8000-00000000aaaa', '0193a5b0-7c00-7000-8000-00000000d002', 0);
    DELETE FROM users WHERE id = '0193a5b0-7c00-7000-8000-00000000aaaa';
    SELECT count(*) INTO remaining FROM (
        SELECT user_id FROM tombstones UNION ALL SELECT user_id FROM device_sync_states UNION ALL SELECT user_id FROM quests
    ) rows WHERE user_id = '0193a5b0-7c00-7000-8000-00000000aaaa';
    ASSERT remaining = 0, format('Nach der Kontolöschung blieben %s Zeilen übrig', remaining);
    SELECT count(*) INTO remaining FROM tombstones WHERE user_id = '0193a5b0-7c00-7000-8000-00000000bbbb';
    ASSERT remaining = 1, 'Die Kontolöschung hat fremde Vermerke entfernt';
END $$;

-- 12. Nach 150 Tagen ohne Kontakt gibt es einmal einen Hinweis mit Ablaufdatum; meldet sich das Gerät, endet er.
DO $$
DECLARE warned integer; expires timestamptz;
BEGIN
    INSERT INTO device_sync_states (user_id, device_id, last_seen_at)
    VALUES ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d104', now() - interval '160 days');
    SELECT count(*), max(expires_at) INTO warned, expires FROM mark_expiring_devices();
    ASSERT warned = 1, format('Erwartet: ein Hinweis, gefunden: %s', warned);
    ASSERT expires = now() - interval '160 days' + interval '180 days', 'Ablauf 180 Tage nach dem letzten Kontakt';
    SELECT count(*) INTO warned FROM mark_expiring_devices();
    ASSERT warned = 0, 'Der Hinweis kommt nur einmal';
    ASSERT touch_device('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d104', 0),
        'Ein gewarntes Gerät ist noch aktiv';
    ASSERT (SELECT expiry_warned_at FROM device_sync_states WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d104') IS NULL,
        'Mit dem Kontakt endet der Hinweis';
END $$;

-- 13. Die 180-Tage-Regel gilt beim Kontakt und beim Upload selbst, auch bevor die Wartungsaufgabe lief (E13-Auflage).
DO $$
BEGIN
    INSERT INTO device_sync_states (user_id, device_id, last_seen_at) VALUES
        ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d105', now() - interval '181 days'),
        ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d106', now() - interval '179 days'),
        ('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d107', now() - interval '181 days');
    ASSERT NOT touch_device('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d105', 0),
        'Ein abgelaufenes Gerät meldet sich nicht zurück';
    ASSERT (SELECT revoke_reason = 'inactive' AND last_seen_at < now() - interval '180 days'
            FROM device_sync_states WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d105'),
        'Das abgelaufene Gerät ist ausgemustert, sein Kontakt verlängert nichts';
    ASSERT touch_device('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d106', 0),
        'Vor dem Ablauf bleibt ein Gerät aktiv';
    ASSERT device_is_revoked('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d107'),
        'Auch der Upload erkennt den Ablauf';
    ASSERT (SELECT revoke_reason FROM device_sync_states WHERE device_id = '0193a5b0-7c00-7000-8000-00000000d107')
        = 'inactive', 'Der Upload mustert das abgelaufene Gerät aus';
    ASSERT NOT device_is_revoked('0193a5b0-7c00-7000-8000-00000000bbbb', '0193a5b0-7c00-7000-8000-00000000d199'),
        'Ein unbekanntes Gerät gilt nicht als abgemeldet';
END $$;

-- 14. Korrekturen von Zeitstempeln gehören zum Konto und gehen mit ihm.
DO $$
BEGIN
    INSERT INTO stamp_corrections (user_id, original_stamp, table_name, row_id, device_id, corrected_stamp)
    VALUES ('0193a5b0-7c00-7000-8000-00000000bbbb', 'o', 'quests', '0193a5b0-7c00-7000-8000-000000000c40',
            '0193a5b0-7c00-7000-8000-00000000d104', 'k');
    DELETE FROM users WHERE id = '0193a5b0-7c00-7000-8000-00000000bbbb';
    ASSERT NOT EXISTS (SELECT 1 FROM stamp_corrections), 'Korrekturen überleben die Kontolöschung nicht';
END $$;

ROLLBACK;

\echo 'V1-Sync: alle Prüfungen bestanden'
