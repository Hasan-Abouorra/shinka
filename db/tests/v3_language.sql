-- Prüft die Zusagen von V3 (Sprachmodul, ADR 0008 und 0024) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v3_language.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000dd01'), ('0193a5b0-7c00-7000-8000-00000000dd02');

-- 1. Eine Sprache mit täglicher Quest, Vorlage, Eintrag und zwei Karten lässt sich anlegen.
DO $$
BEGIN
    INSERT INTO quests (id, user_id, title, lens, payload, payload_version, due_on, recurrence_rule)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d10', '0193a5b0-7c00-7000-8000-00000000dd01', 'Spanisch', 'language',
            '{"v": 1, "languageId": "0193a5b0-7c00-7000-8000-000000000d11"}', 1, '2026-12-21', 'FREQ=DAILY');
    INSERT INTO languages (id, user_id, name, code, daily_quest_id)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d11', '0193a5b0-7c00-7000-8000-00000000dd01', 'Spanisch', 'es',
            '0193a5b0-7c00-7000-8000-000000000d10');
    INSERT INTO vocab_templates (id, user_id, language_id, payload, payload_version)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d12', '0193a5b0-7c00-7000-8000-00000000dd01',
            '0193a5b0-7c00-7000-8000-000000000d11', '{"v": 1}', 1);
    INSERT INTO vocab_entries (id, user_id, language_id, template_id, payload, payload_version, tags)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d13', '0193a5b0-7c00-7000-8000-00000000dd01',
            '0193a5b0-7c00-7000-8000-000000000d11', '0193a5b0-7c00-7000-8000-000000000d12',
            '{"v": 1, "fields": [{"key": "word", "value": "beber"}]}', 1, '["Essen"]');
    INSERT INTO cards (id, user_id, entry_id, direction) VALUES
        ('0193a5b0-7c00-7000-8000-000000000d14', '0193a5b0-7c00-7000-8000-00000000dd01',
         '0193a5b0-7c00-7000-8000-000000000d13', 'forward'),
        ('0193a5b0-7c00-7000-8000-000000000d15', '0193a5b0-7c00-7000-8000-00000000dd01',
         '0193a5b0-7c00-7000-8000-000000000d13', 'reverse');
    ASSERT (SELECT new_cards_per_day = 10 AND desired_retention = 90 AND ignore_marks AND base_language = 'de'
            FROM languages WHERE id = '0193a5b0-7c00-7000-8000-000000000d11'),
        'Standardwerte der Sprache stimmen nicht';
END $$;

-- 2. Codes nach BCP 47, Behaltensquote 70 bis 97 und Tagespensum 0 bis 200; anderes lehnt die Datenbank ab.
DO $$
DECLARE bad text[];
BEGIN
    INSERT INTO languages (id, user_id, name, code)
    VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd01', 'Chinesisch', 'zh-Hant');
    FOREACH bad SLICE 1 IN ARRAY ARRAY[
        ARRAY['code', 'spanisch'], ARRAY['code', 'e'], ARRAY['retention', '69'], ARRAY['retention', '98'],
        ARRAY['per_day', '201'], ARRAY['base', 'fr'], ARRAY['name', '']] LOOP
        BEGIN
            INSERT INTO languages (id, user_id, name, code, desired_retention, new_cards_per_day, base_language)
            VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd01',
                    CASE WHEN bad[1] = 'name' THEN bad[2] ELSE 'X' END,
                    CASE WHEN bad[1] = 'code' THEN bad[2] ELSE 'es' END,
                    CASE WHEN bad[1] = 'retention' THEN bad[2]::smallint ELSE 90 END,
                    CASE WHEN bad[1] = 'per_day' THEN bad[2]::smallint ELSE 10 END,
                    CASE WHEN bad[1] = 'base' THEN bad[2] ELSE 'de' END);
            RAISE EXCEPTION 'Ungültiger Wert wurde gespeichert: % = %', bad[1], bad[2];
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 3. Eine Karte je Eintrag und Richtung; Version und Nutzlast gehören zusammen.
DO $$
BEGIN
    BEGIN
        INSERT INTO cards (id, user_id, entry_id, direction)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd01', '0193a5b0-7c00-7000-8000-000000000d13', 'forward');
        RAISE EXCEPTION 'Zweite Karte derselben Richtung wurde gespeichert';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO cards (id, user_id, entry_id, direction)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd01', '0193a5b0-7c00-7000-8000-000000000d13', 'sideways');
        RAISE EXCEPTION 'Unbekannte Richtung wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    BEGIN
        UPDATE vocab_entries SET payload = '{"v": 2, "fields": []}' WHERE id = '0193a5b0-7c00-7000-8000-000000000d13';
        RAISE EXCEPTION 'Nutzlast mit anderer Version als payload_version wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END $$;

-- 4. Kein Verweis über Kontogrenzen: Ein anderes Konto kann keinen Eintrag an diese Sprache hängen.
DO $$
BEGIN
    BEGIN
        INSERT INTO vocab_entries (id, user_id, language_id, template_id, payload, payload_version)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd02', '0193a5b0-7c00-7000-8000-000000000d11',
                '0193a5b0-7c00-7000-8000-000000000d12', '{"v": 1}', 1);
        RAISE EXCEPTION 'Eintrag eines anderen Kontos hängt an fremder Sprache';
    EXCEPTION WHEN foreign_key_violation THEN
        NULL;
    END;
END $$;

-- 5. Bewertungen sind unveränderlich, auch ohne Karte; Bewertung 1 bis 4 und bekannte Übungsformen.
DO $$
BEGIN
    INSERT INTO review_logs (id, user_id, card_id, rating, method, reviewed_at, local_day, duration_ms)
    VALUES ('0193a5b0-7c00-7000-8000-000000000d20', '0193a5b0-7c00-7000-8000-00000000dd01',
            '0193a5b0-7c00-7000-8000-000000000d14', 3, 'flashcard', '2026-12-21T08:00:00Z', '2026-12-21', 4200),
           ('0193a5b0-7c00-7000-8000-000000000d21', '0193a5b0-7c00-7000-8000-00000000dd01',
            '0193a5b0-7c00-7000-8000-000000000d99', 1, 'typing', '2026-12-21T08:01:00Z', '2026-12-21', NULL);
    BEGIN
        UPDATE review_logs SET rating = 4 WHERE id = '0193a5b0-7c00-7000-8000-000000000d20';
        RAISE EXCEPTION 'Bewertung wurde geändert';
    EXCEPTION WHEN integrity_constraint_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO review_logs (id, user_id, card_id, rating, method, reviewed_at, local_day)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd01', '0193a5b0-7c00-7000-8000-000000000d14',
                5, 'flashcard', now(), current_date);
        RAISE EXCEPTION 'Bewertung 5 wurde gespeichert';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
    BEGIN
        INSERT INTO review_logs (id, user_id, card_id, rating, method, reviewed_at, local_day)
        VALUES (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000dd01', '0193a5b0-7c00-7000-8000-000000000d14',
                3, 'multiple_choice', now(), current_date);
        RAISE EXCEPTION 'Wiedererkennen darf den Plan nicht ändern und hat keine Zeile im Protokoll';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;
END $$;

-- 6. Wer die tägliche Quest löscht, behält die Sprache; der Verweis wird leer.
DO $$
BEGIN
    DELETE FROM quests WHERE id = '0193a5b0-7c00-7000-8000-000000000d10';
    ASSERT (SELECT daily_quest_id IS NULL FROM languages WHERE id = '0193a5b0-7c00-7000-8000-000000000d11'),
        'Die Sprache zeigt noch auf die gelöschte Quest';
END $$;

-- 7. Eine gelöschte Sprache nimmt Vorlage, Einträge und Karten mit und hinterlässt für jede Zeile einen
--    Löschvermerk; das Lernprotokoll bleibt.
DO $$
BEGIN
    DELETE FROM languages WHERE id = '0193a5b0-7c00-7000-8000-000000000d11';
    ASSERT (SELECT count(*) FROM vocab_entries WHERE language_id = '0193a5b0-7c00-7000-8000-000000000d11') = 0,
        'Einträge der gelöschten Sprache sind noch da';
    ASSERT (SELECT count(*) FROM tombstones WHERE row_id IN (
                '0193a5b0-7c00-7000-8000-000000000d11', '0193a5b0-7c00-7000-8000-000000000d12',
                '0193a5b0-7c00-7000-8000-000000000d13', '0193a5b0-7c00-7000-8000-000000000d14',
                '0193a5b0-7c00-7000-8000-000000000d15')) = 5,
        'Nicht jede mitgelöschte Zeile hat einen Löschvermerk';
    ASSERT (SELECT count(*) FROM review_logs WHERE user_id = '0193a5b0-7c00-7000-8000-00000000dd01') = 2,
        'Das Lernprotokoll hat Bewertungen verloren';
    BEGIN
        INSERT INTO cards (id, user_id, entry_id, direction)
        VALUES ('0193a5b0-7c00-7000-8000-000000000d14', '0193a5b0-7c00-7000-8000-00000000dd01',
                '0193a5b0-7c00-7000-8000-000000000d13', 'forward');
        RAISE EXCEPTION 'Gelöschte Karte kam zurück';
    EXCEPTION WHEN integrity_constraint_violation THEN
        NULL;
    END;
END $$;

-- 8. Eine Kontolöschung nimmt alles mit, auch das Lernprotokoll.
DO $$
BEGIN
    DELETE FROM users WHERE id = '0193a5b0-7c00-7000-8000-00000000dd01';
    ASSERT (SELECT count(*) FROM languages WHERE user_id = '0193a5b0-7c00-7000-8000-00000000dd01') = 0,
        'Sprachen eines gelöschten Kontos sind noch da';
    ASSERT (SELECT count(*) FROM review_logs WHERE user_id = '0193a5b0-7c00-7000-8000-00000000dd01') = 0,
        'Bewertungen eines gelöschten Kontos sind noch da';
END $$;

ROLLBACK;
