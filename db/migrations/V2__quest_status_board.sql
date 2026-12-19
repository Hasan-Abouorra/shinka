-- Schritt 4, Teil 2 (E17, ADR 0020 und 0021): Das Board hat die Spalten Backlog, Aktiv, Review und
-- Fertig. Backlog ist `open`, Fertig ist `done`; Aktiv und Review bekommen eigene Werte.
-- `archived` bleibt für Quests, die nirgends mehr erscheinen sollen.
ALTER TABLE quests DROP CONSTRAINT quests_status_check;
ALTER TABLE quests ADD CONSTRAINT quests_status_check
    CHECK (status IN ('open', 'active', 'review', 'done', 'archived'));
