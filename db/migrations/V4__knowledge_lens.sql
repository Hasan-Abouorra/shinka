-- Roadmap-Schritt 6, Teil 2: Wissens-Lens (ADR 0025).
-- Quellen, Teilfragen und Einträge der Zeitleiste sind Zeilen in quest_items (V1); Erkenntnisse stehen
-- in notes (V1). Neu sind Tags an Erkenntnissen und eine Tabelle für Verknüpfungen.

-- Tags einer Erkenntnis, wie bei Quests und Einträgen einer Sprache.
ALTER TABLE notes ADD COLUMN tags jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags) = 'array');

-- Verknüpfungen verweisen mit Konto auf ihre Erkenntnis, wie alle Fremdschlüssel zwischen Konto-Tabellen.
ALTER TABLE notes ADD CONSTRAINT notes_id_user_id_key UNIQUE (id, user_id);

-- Eine Verknüpfung je Zeile: Eine Erkenntnis verweist auf eine andere Erkenntnis oder auf eine Zeile in
-- quest_items, etwa eine Teilfrage oder einen Eintrag der Zeitleiste. Eigene Zeilen statt einer Liste in
-- einem Feld, damit zwei Geräte sich ergänzen (R1). Verschwindet eine Seite, verschwindet die Verknüpfung.
CREATE TABLE note_links (
    id             uuid        PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    note_id        uuid        NOT NULL,
    target_note_id uuid,
    target_item_id uuid,
    field_versions jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT note_links_one_target CHECK (num_nonnulls(target_note_id, target_item_id) = 1),
    CONSTRAINT note_links_not_to_itself CHECK (target_note_id IS DISTINCT FROM note_id),
    UNIQUE (id, user_id),
    FOREIGN KEY (note_id, user_id) REFERENCES notes (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (target_note_id, user_id) REFERENCES notes (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (target_item_id, user_id) REFERENCES quest_items (id, user_id) ON DELETE CASCADE
);
CREATE INDEX note_links_user_idx ON note_links (user_id);
CREATE INDEX note_links_note_idx ON note_links (note_id);

-- Löschvermerke wie in V1, auch für Verknüpfungen, die per Kaskade mit ihrer Erkenntnis verschwinden.
CREATE TRIGGER note_links_leave_tombstone AFTER DELETE ON note_links
    FOR EACH ROW EXECUTE FUNCTION record_tombstone();
CREATE TRIGGER note_links_stay_deleted BEFORE INSERT ON note_links
    FOR EACH ROW EXECUTE FUNCTION forbid_resurrection();
