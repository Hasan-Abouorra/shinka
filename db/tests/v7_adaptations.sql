-- Prüft die Zusagen von V7 (Anpassungen, ADR 0033) gegen eine echte PostgreSQL-Datenbank.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v7_adaptations.sql
-- Jeder Block bricht mit einer Meldung ab, wenn eine Zusage nicht hält.

BEGIN;

INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000ad01');
INSERT INTO profiles (id, user_id) VALUES ('0193a5b0-7c00-7000-8000-00000000ad01', '0193a5b0-7c00-7000-8000-00000000ad01');

-- 1. Ein neues Profil hat keine eigene Stufe (NULL heißt „nur vorschlagen“); unbekannte Stufen scheitern.
DO $$
DECLARE
    statement text;
BEGIN
    ASSERT (SELECT adaptation_mode IS NULL FROM profiles WHERE id = '0193a5b0-7c00-7000-8000-00000000ad01'),
        'Ein neues Profil hat schon eine Stufe für Anpassungen';
    UPDATE profiles SET adaptation_mode = 'hint' WHERE id = '0193a5b0-7c00-7000-8000-00000000ad01';
    UPDATE profiles SET adaptation_mode = 'off' WHERE id = '0193a5b0-7c00-7000-8000-00000000ad01';
    FOREACH statement IN ARRAY ARRAY[
        'UPDATE profiles SET adaptation_mode = ''auto''',
        'UPDATE profiles SET adaptation_mode = ''Hint'''
    ] LOOP
        BEGIN
            EXECUTE statement || ' WHERE id = ''0193a5b0-7c00-7000-8000-00000000ad01''';
            RAISE EXCEPTION 'Angenommen: %', statement;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 2. Ein Eintrag beginnt als Vorschlag, nicht angeheftet und ohne Entscheidung; Grund und Änderung sind Pflicht.
DO $$
BEGIN
    INSERT INTO adaptations (id, user_id, rule, target, title, reason, basis, change) VALUES
        ('0193a5b0-7c00-7000-8000-00000000ad11', '0193a5b0-7c00-7000-8000-00000000ad01', 'quest.recurring_pattern',
         '0193a5b0-7c00-7000-8000-00000000ad21', 'Mobility jede Woche', 'In drei von vier Wochen neu angelegt.',
         '{"weeks": 3}', '{"table": "quests", "column": "recurrence_rule", "before": null, "after": "FREQ=WEEKLY;BYDAY=MO"}');
    ASSERT (SELECT status = 'suggested' AND NOT pinned AND decided_at IS NULL FROM adaptations
            WHERE id = '0193a5b0-7c00-7000-8000-00000000ad11'),
        'Ein neuer Eintrag ist kein offener Vorschlag';
    UPDATE adaptations SET status = 'active', pinned = true, decided_at = now()
    WHERE id = '0193a5b0-7c00-7000-8000-00000000ad11';
    BEGIN
        INSERT INTO adaptations (id, user_id, rule, target, title, reason) VALUES
            (gen_random_uuid(), '0193a5b0-7c00-7000-8000-00000000ad01', 'language.daily_goal',
             '0193a5b0-7c00-7000-8000-00000000ad22', 'Ziel senken', 'Fünfmal verfehlt.');
        RAISE EXCEPTION 'Eintrag ohne Änderung wurde gespeichert';
    EXCEPTION WHEN not_null_violation THEN
        NULL;
    END;
END $$;

-- 3. Unbekannte Status, Regeln ohne Punkt, leere Titel und Listen statt Objekten lehnt die Datenbank ab.
DO $$
DECLARE
    statement text;
BEGIN
    FOREACH statement IN ARRAY ARRAY[
        'UPDATE adaptations SET status = ''applied''',
        'UPDATE adaptations SET rule = ''recurring''',
        'UPDATE adaptations SET rule = ''Quest.Recurring''',
        'UPDATE adaptations SET title = ''''',
        'UPDATE adaptations SET reason = ''''',
        'UPDATE adaptations SET basis = ''[]''',
        'UPDATE adaptations SET change = ''"FREQ=WEEKLY"'''
    ] LOOP
        BEGIN
            EXECUTE statement || ' WHERE id = ''0193a5b0-7c00-7000-8000-00000000ad11''';
            RAISE EXCEPTION 'Angenommen: %', statement;
        EXCEPTION WHEN check_violation THEN
            NULL;
        END;
    END LOOP;
END $$;

-- 4. Ein gelöschter Eintrag hinterlässt einen Löschvermerk und kommt nicht mit derselben ID zurück (ADR 0015).
DO $$
BEGIN
    DELETE FROM adaptations WHERE id = '0193a5b0-7c00-7000-8000-00000000ad11';
    ASSERT (SELECT count(*) FROM tombstones WHERE row_id = '0193a5b0-7c00-7000-8000-00000000ad11' AND table_name = 'adaptations') = 1,
        'Der gelöschte Eintrag hat keinen Löschvermerk';
    BEGIN
        INSERT INTO adaptations (id, user_id, rule, target, title, reason, change) VALUES
            ('0193a5b0-7c00-7000-8000-00000000ad11', '0193a5b0-7c00-7000-8000-00000000ad01', 'quest.recurring_pattern',
             '0193a5b0-7c00-7000-8000-00000000ad21', 'Mobility jede Woche', 'In drei von vier Wochen neu angelegt.', '{}');
        RAISE EXCEPTION 'Gelöschter Eintrag kam zurück';
    EXCEPTION WHEN integrity_constraint_violation THEN
        NULL;
    END;
END $$;

ROLLBACK;
