-- Prüft die Zusagen von V4 (Wissens-Lens, ADR 0025) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v4_knowledge.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000ee01'), ('0193a5b0-7c00-7000-8000-00000000ee02');

-- 1. Eine Recherche mit Quelle, Teilfrage, Eintrag der Zeitleiste und zwei Erkenntnissen; Tags sind eine Liste.
DO $$
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000e10', '0193a5b0-7c00-7000-8000-00000000ee01', 'Weimar', 'knowledge',
            '{"v": 1, "researchQuestion": "Warum scheiterte Weimar?"}', 1);
    INSERT INTO quest_items (id, user_id, quest_id, kind, position, payload, payload_version) VALUES
        ('0193a5b0-7c00-7000-8000-000000000e11', '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e10',
         'source', 0, '{"v": 2, "title": "Weimar 1918–1933", "sourceType": "book", "pagesTotal": 600, "pagesRead": 228}', 2),
        ('0193a5b0-7c00-7000-8000-000000000e12', '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e10',
         'subquestion', 1, '{"v": 2, "text": "Welche Rolle spielte Artikel 48?"}', 2),
        ('0193a5b0-7c00-7000-8000-000000000e13', '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e10',
         'timeline_entry', 2, '{"v": 1, "year": 1919, "text": "Die Verfassung tritt in Kraft."}', 1);
    INSERT INTO notes (id, user_id, quest_id, source_item_id, body, page, tags) VALUES
        ('0193a5b0-7c00-7000-8000-000000000e14', '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e10',
         '0193a5b0-7c00-7000-8000-000000000e11', 'Artikel 48 erlaubte Notverordnungen.', 'S. 112', '["Verfassung", "Exekutive"]');
    INSERT INTO notes (id, user_id, quest_id, body) VALUES
        ('0193a5b0-7c00-7000-8000-000000000e15', '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e10',
         'These: Die Fünf-Prozent-Hürde antwortet auf die Zersplitterung.');
    ASSERT (SELECT tags = '[]'::jsonb FROM notes WHERE id = '0193a5b0-7c00-7000-8000-000000000e15'),
        'Eine Erkenntnis ohne Tags hat keine leere Liste';
    BEGIN
        UPDATE notes SET tags = '{"tag": "Verfassung"}' WHERE id = '0193a5b0-7c00-7000-8000-000000000e15';
        RAISE EXCEPTION 'Tags als Objekt wurden gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END $$;

-- 2. Verknüpfungen zeigen auf genau ein Ziel: eine andere Erkenntnis oder eine Zeile der Quest.
DO $$
BEGIN
    INSERT INTO note_links (id, user_id, note_id, target_note_id, target_item_id) VALUES
        ('0193a5b0-7c00-7000-8000-000000000e20', '0193a5b0-7c00-7000-8000-00000000ee01',
         '0193a5b0-7c00-7000-8000-000000000e14', '0193a5b0-7c00-7000-8000-000000000e15', NULL),
        ('0193a5b0-7c00-7000-8000-000000000e21', '0193a5b0-7c00-7000-8000-00000000ee01',
         '0193a5b0-7c00-7000-8000-000000000e14', NULL, '0193a5b0-7c00-7000-8000-000000000e12'),
        ('0193a5b0-7c00-7000-8000-000000000e22', '0193a5b0-7c00-7000-8000-00000000ee01',
         '0193a5b0-7c00-7000-8000-000000000e15', NULL, '0193a5b0-7c00-7000-8000-000000000e13');
    BEGIN
        INSERT INTO note_links (id, user_id, note_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e14');
        RAISE EXCEPTION 'Verknüpfung ohne Ziel wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_note_id, target_item_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e14',
             '0193a5b0-7c00-7000-8000-000000000e15', '0193a5b0-7c00-7000-8000-000000000e12');
        RAISE EXCEPTION 'Verknüpfung mit zwei Zielen wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_note_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e14',
             '0193a5b0-7c00-7000-8000-000000000e14');
        RAISE EXCEPTION 'Verknüpfung einer Erkenntnis mit sich selbst wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END $$;

-- 3. Kein Verweis über Kontogrenzen, in keiner Richtung, und keiner ins Leere.
DO $$
BEGIN
    INSERT INTO notes (id, user_id, body) VALUES
        ('0193a5b0-7c00-7000-8000-000000000e30', '0193a5b0-7c00-7000-8000-00000000ee02', 'Erkenntnis des anderen Kontos');
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_note_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee02', '0193a5b0-7c00-7000-8000-000000000e14',
             '0193a5b0-7c00-7000-8000-000000000e30');
        RAISE EXCEPTION 'Ein anderes Konto hat eine fremde Erkenntnis verknüpft';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_note_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee02', '0193a5b0-7c00-7000-8000-000000000e30',
             '0193a5b0-7c00-7000-8000-000000000e14');
        RAISE EXCEPTION 'Ein anderes Konto verweist auf eine fremde Erkenntnis';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_item_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee02', '0193a5b0-7c00-7000-8000-000000000e30',
             '0193a5b0-7c00-7000-8000-000000000e12');
        RAISE EXCEPTION 'Ein anderes Konto verweist auf eine fremde Teilfrage';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_note_id) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e14',
             '0193a5b0-7c00-7000-8000-000000000e99');
        RAISE EXCEPTION 'Verknüpfung auf eine Erkenntnis, die es nicht gibt, wurde gespeichert';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
END $$;

-- 4. Wer eine Teilfrage löscht, löscht ihre Verknüpfungen mit, samt Löschvermerk; die Erkenntnis bleibt.
DO $$
BEGIN
    DELETE FROM quest_items WHERE id = '0193a5b0-7c00-7000-8000-000000000e12';
    ASSERT (SELECT count(*) FROM note_links WHERE id = '0193a5b0-7c00-7000-8000-000000000e21') = 0,
        'Die Verknüpfung mit der gelöschten Teilfrage ist noch da';
    ASSERT (SELECT count(*) FROM tombstones WHERE row_id = '0193a5b0-7c00-7000-8000-000000000e21' AND table_name = 'note_links') = 1,
        'Die mitgelöschte Verknüpfung hat keinen Löschvermerk';
    ASSERT (SELECT count(*) FROM notes WHERE id = '0193a5b0-7c00-7000-8000-000000000e14') = 1,
        'Die Erkenntnis verschwand mit der Teilfrage';
    BEGIN
        INSERT INTO note_links (id, user_id, note_id, target_note_id) VALUES
            ('0193a5b0-7c00-7000-8000-000000000e21', '0193a5b0-7c00-7000-8000-00000000ee01',
             '0193a5b0-7c00-7000-8000-000000000e14', '0193a5b0-7c00-7000-8000-000000000e15');
        RAISE EXCEPTION 'Gelöschte Verknüpfung kam zurück';
    EXCEPTION WHEN integrity_constraint_violation THEN
        NULL;
    END;
END $$;

-- 5. Eine gelöschte Erkenntnis nimmt ihre Verknüpfungen in beide Richtungen mit; eine gelöschte Quelle
--    lässt die Erkenntnis ohne Quelle zurück, eine gelöschte Quest lässt sie ohne Quest zurück.
DO $$
BEGIN
    DELETE FROM notes WHERE id = '0193a5b0-7c00-7000-8000-000000000e15';
    ASSERT (SELECT count(*) FROM note_links WHERE id IN (
                '0193a5b0-7c00-7000-8000-000000000e20', '0193a5b0-7c00-7000-8000-000000000e22')) = 0,
        'Verknüpfungen der gelöschten Erkenntnis sind noch da';
    DELETE FROM quest_items WHERE id = '0193a5b0-7c00-7000-8000-000000000e11';
    ASSERT (SELECT source_item_id IS NULL FROM notes WHERE id = '0193a5b0-7c00-7000-8000-000000000e14'),
        'Die Erkenntnis zeigt noch auf die gelöschte Quelle';
    DELETE FROM quests WHERE id = '0193a5b0-7c00-7000-8000-000000000e10';
    ASSERT (SELECT quest_id IS NULL FROM notes WHERE id = '0193a5b0-7c00-7000-8000-000000000e14'),
        'Die Erkenntnis zeigt noch auf die gelöschte Quest';
END $$;

-- 6. Eine Kontolöschung nimmt Erkenntnisse und Verknüpfungen mit.
DO $$
BEGIN
    INSERT INTO notes (id, user_id, body) VALUES
        ('0193a5b0-7c00-7000-8000-000000000e16', '0193a5b0-7c00-7000-8000-00000000ee01', 'Noch eine Erkenntnis');
    INSERT INTO note_links (id, user_id, note_id, target_note_id) VALUES
        (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ee01', '0193a5b0-7c00-7000-8000-000000000e16',
         '0193a5b0-7c00-7000-8000-000000000e14');
    DELETE FROM users WHERE id = '0193a5b0-7c00-7000-8000-00000000ee01';
    ASSERT (SELECT count(*) FROM notes WHERE user_id = '0193a5b0-7c00-7000-8000-00000000ee01') = 0,
        'Erkenntnisse eines gelöschten Kontos sind noch da';
    ASSERT (SELECT count(*) FROM note_links WHERE user_id = '0193a5b0-7c00-7000-8000-00000000ee01') = 0,
        'Verknüpfungen eines gelöschten Kontos sind noch da';
END $$;

ROLLBACK;
