-- Roadmap-Schritt 8, Teil 5: Anpassungen (ADR 0033).

-- Wie die App sich anpasst: nur vorschlagen, automatisch mit Hinweis oder gar nicht. NULL heißt der Standard
-- der App, „nur vorschlagen“, wie bei den Einstellungen aus V6.
ALTER TABLE profiles ADD COLUMN adaptation_mode text CHECK (adaptation_mode IN ('suggest', 'hint', 'off'));

-- Anpassungs-Log: je Vorschlag oder Anpassung eine Zeile mit Regel, Ziel, Grund, Datenbasis und der Änderung
-- samt altem und neuem Wert, damit sie sich zurücknehmen lässt. Je Feld gewinnt die letzte Änderung (E9);
-- zwei Geräte können denselben Vorschlag anlegen, die App fasst Zeilen mit gleicher Regel und gleichem Ziel
-- zusammen.
CREATE TABLE adaptations (
    id             uuid        PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    rule           text        NOT NULL CHECK (rule ~ '^[a-z]+(\.[a-z_]+)+$'),
    target         uuid        NOT NULL,
    status         text        NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'active', 'declined', 'undone')),
    title          text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    reason         text        NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
    basis          jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(basis) = 'object'),
    change         jsonb       NOT NULL CHECK (jsonb_typeof(change) = 'object'),
    pinned         boolean     NOT NULL DEFAULT false,
    decided_at     timestamptz,
    field_versions jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, user_id)
);
CREATE INDEX adaptations_user_idx ON adaptations (user_id);

-- Löschvermerke wie in V1 (ADR 0015).
CREATE TRIGGER adaptations_leave_tombstone AFTER DELETE ON adaptations
    FOR EACH ROW EXECUTE FUNCTION record_tombstone();
CREATE TRIGGER adaptations_stay_deleted BEFORE INSERT ON adaptations
    FOR EACH ROW EXECUTE FUNCTION forbid_resurrection();
