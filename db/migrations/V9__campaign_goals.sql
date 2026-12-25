-- Roadmap-Schritt 9, Teil 3: Ziele der Kampagnen (ADR 0038).
-- Eine Kampagne kann ein messbares Ziel haben: eine Übung mit Start und Ziel in Kilogramm oder Wiederholungen,
-- eine Zahl gelernter Wörter einer Sprache oder Wochen in Serie. Das Ziel ist ein Feld mit einem Stempel (E9),
-- damit sich Übung, Start und Ziel zweier Geräte nicht mischen. NULL heißt kein Ziel.
-- Ob das Ziel zum Bereich passt, prüft die App: Bereich und Ziel ändern sich als getrennte Felder.
--
-- Die Prüfung vergleicht Zahlen als JSON, ohne Umwandlung: So scheitert ein Text an der Stelle einer Zahl an der
-- Prüfung und nicht mit einem Fehler beim Umwandeln. Ganze Zahlen erkennt sie an ihrer Schreibweise.
ALTER TABLE campaigns ADD COLUMN goal jsonb;
-- COALESCE, weil eine Prüfung mit dem Ergebnis NULL als erfüllt gälte, etwa wenn ein Schlüssel fehlt.
ALTER TABLE campaigns ADD CONSTRAINT campaigns_goal_check CHECK (
    goal IS NULL OR COALESCE(
        jsonb_typeof(goal) = 'object'
        AND goal->'v' = '1'::jsonb
        AND CASE goal->>'kind'
            WHEN 'weight' THEN
                goal - ARRAY['v', 'kind', 'exercise', 'start', 'target'] = '{}'::jsonb
                AND jsonb_typeof(goal->'exercise') = 'string'
                AND char_length(goal->>'exercise') BETWEEN 1 AND 80
                AND jsonb_typeof(goal->'start') = 'number'
                AND jsonb_typeof(goal->'target') = 'number'
                AND goal->'start' >= '0'::jsonb
                AND goal->'target' > goal->'start'
                AND goal->'target' <= '1000'::jsonb
            WHEN 'reps' THEN
                goal - ARRAY['v', 'kind', 'exercise', 'start', 'target'] = '{}'::jsonb
                AND jsonb_typeof(goal->'exercise') = 'string'
                AND char_length(goal->>'exercise') BETWEEN 1 AND 80
                AND jsonb_typeof(goal->'start') = 'number'
                AND jsonb_typeof(goal->'target') = 'number'
                AND goal->>'start' ~ '^[0-9]+$'
                AND goal->>'target' ~ '^[0-9]+$'
                AND goal->'target' > goal->'start'
                AND goal->'target' <= '1000'::jsonb
            WHEN 'words' THEN
                goal - ARRAY['v', 'kind', 'languageId', 'target'] = '{}'::jsonb
                AND jsonb_typeof(goal->'languageId') = 'string'
                AND goal->>'languageId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                AND jsonb_typeof(goal->'target') = 'number'
                AND goal->>'target' ~ '^[0-9]+$'
                AND goal->'target' >= '1'::jsonb
                AND goal->'target' <= '100000'::jsonb
            WHEN 'streak' THEN
                goal - ARRAY['v', 'kind', 'weeks'] = '{}'::jsonb
                AND jsonb_typeof(goal->'weeks') = 'number'
                AND goal->>'weeks' ~ '^[0-9]+$'
                AND goal->'weeks' >= '1'::jsonb
                AND goal->'weeks' <= '520'::jsonb
            ELSE false
        END,
        false
    )
);

-- Abschließen und Wieder öffnen (ADR 0038, Punkt 5); eine Kampagne wird dabei nicht gelöscht.
ALTER TABLE campaigns ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done'));
