-- Prüft, dass Export und Kontolöschung jede Tabelle erfassen (ADR 0017).
-- Der Export liest jede Tabelle mit user_id, die Löschung entfernt die Zeile in users und verlässt sich
-- auf ON DELETE CASCADE. Eine neue Tabelle, die diese Regeln bricht, fällt hier auf.
-- Aufruf: psql -v ON_ERROR_STOP=1 -f db/tests/v1_accounts.sql

BEGIN;

-- 1. Jede Tabelle außer users trägt user_id; sonst fehlte sie in Export und Löschung.
DO $$
DECLARE missing text[];
BEGIN
    SELECT array_agg(c.relname::text ORDER BY c.relname) INTO missing
    FROM pg_class c
    WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind = 'r'
      AND c.relname NOT IN ('users', 'flyway_schema_history')
      AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                      WHERE a.attrelid = c.oid AND a.attname = 'user_id' AND NOT a.attisdropped);
    ASSERT missing IS NULL, format('Tabellen ohne user_id: %s', missing);
END $$;

-- 2. Jede user_id verweist mit ON DELETE CASCADE auf users.
DO $$
DECLARE loose text[];
BEGIN
    SELECT array_agg(c.relname::text ORDER BY c.relname) INTO loose
    FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'user_id' AND NOT a.attisdropped
    WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind = 'r'
      AND NOT EXISTS (SELECT 1 FROM pg_constraint k
                      WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.confrelid = 'users'::regclass
                        AND k.confdeltype = 'c' AND k.conkey = ARRAY[a.attnum]);
    ASSERT loose IS NULL, format('user_id ohne Kaskade auf users: %s', loose);
END $$;

-- 3. Gleichzeitige erste Anmeldungen bleiben ein Konto: Eine Identität gehört genau einem Konto.
DO $$
BEGIN
    INSERT INTO users (id) VALUES ('0193a5b0-7c00-7000-8000-00000000eee1'), ('0193a5b0-7c00-7000-8000-00000000eee2');
    INSERT INTO identities (provider, subject, user_id) VALUES ('https://auth.test', 'doppelt', '0193a5b0-7c00-7000-8000-00000000eee1');
    BEGIN
        INSERT INTO identities (provider, subject, user_id) VALUES ('https://auth.test', 'doppelt', '0193a5b0-7c00-7000-8000-00000000eee2');
        RAISE EXCEPTION 'Eine Identität wurde zwei Konten zugeordnet';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;
END $$;

ROLLBACK;

\echo 'V1-Konten: alle Prüfungen bestanden'
