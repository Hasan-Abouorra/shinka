-- V3: Sprachmodul (Roadmap-Schritt 6, Teil 1; E8, ADR 0008 und 0024).
-- Jede Sprache ist eine Zeile, kein Code. Eine Vorlage beschreibt die Felder ihrer Einträge, aus jedem
-- Eintrag entstehen zwei Karten. Bewertungen werden nur angehängt; den Kartenzustand nach FSRS berechnet
-- jedes Gerät daraus selbst (card_states bleibt auf dem Gerät und hat hier keine Tabelle).
--
-- Wie in V1 hängen alle Zeilen am Konto und verweisen über (id, user_id) aufeinander. Tabellen mit
-- einfachen Feldern tragen field_versions und bekommen am Ende die Trigger für Löschvermerke.

-- Code nach BCP 47 wie es, en-GB oder zh-Hant; die Schreibrichtung leitet die App daraus ab.
-- Die Ziel-Behaltensquote steht in Prozent, weil die Geräte nur Text und ganze Zahlen synchronisieren.
CREATE TABLE languages (
    id                uuid        PRIMARY KEY,
    user_id           uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name              text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    code              text        NOT NULL CHECK (char_length(code) <= 35
                                                  AND code ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$'),
    base_language     text        NOT NULL DEFAULT 'de' CHECK (base_language IN ('de', 'en')),
    new_cards_per_day smallint    NOT NULL DEFAULT 10 CHECK (new_cards_per_day BETWEEN 0 AND 200),
    desired_retention smallint    NOT NULL DEFAULT 90 CHECK (desired_retention BETWEEN 70 AND 97),
    ignore_marks      boolean     NOT NULL DEFAULT true,
    -- Die tägliche Quest der Sprache; die App legt sie vor der Sprache an.
    daily_quest_id    uuid,
    field_versions    jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, user_id),
    FOREIGN KEY (daily_quest_id, user_id) REFERENCES quests (id, user_id) ON DELETE SET NULL (daily_quest_id)
);
CREATE INDEX languages_user_idx ON languages (user_id);

-- Felder und Kartenseiten als versionierte Nutzlast (vocab.template.v1); der Server prüft sie gegen das Schema.
CREATE TABLE vocab_templates (
    id              uuid        PRIMARY KEY,
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    language_id     uuid        NOT NULL,
    payload         jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    payload_version integer     NOT NULL,
    field_versions  jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocab_templates_payload_version_matches CHECK (payload_version = (payload ->> 'v')::integer),
    UNIQUE (id, user_id),
    FOREIGN KEY (language_id, user_id) REFERENCES languages (id, user_id) ON DELETE CASCADE
);
CREATE INDEX vocab_templates_user_idx ON vocab_templates (user_id);

-- Felder eines Wortes als versionierte Nutzlast (vocab.entry.v1), Tags als eigene Spalte wie bei Quests.
CREATE TABLE vocab_entries (
    id              uuid        PRIMARY KEY,
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    language_id     uuid        NOT NULL,
    template_id     uuid        NOT NULL,
    payload         jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    payload_version integer     NOT NULL,
    tags            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags) = 'array'),
    field_versions  jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocab_entries_payload_version_matches CHECK (payload_version = (payload ->> 'v')::integer),
    UNIQUE (id, user_id),
    FOREIGN KEY (language_id, user_id) REFERENCES languages (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (template_id, user_id) REFERENCES vocab_templates (id, user_id) ON DELETE CASCADE
);
CREATE INDEX vocab_entries_user_idx ON vocab_entries (user_id);
CREATE INDEX vocab_entries_language_idx ON vocab_entries (language_id);

-- Eine Karte je Eintrag und Richtung. Ihren Zustand nach FSRS speichert sie nicht.
CREATE TABLE cards (
    id             uuid        PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    entry_id       uuid        NOT NULL,
    direction      text        NOT NULL CHECK (direction IN ('forward', 'reverse')),
    field_versions jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, user_id),
    UNIQUE (entry_id, direction),
    FOREIGN KEY (entry_id, user_id) REFERENCES vocab_entries (id, user_id) ON DELETE CASCADE
);
CREATE INDEX cards_user_idx ON cards (user_id);

-- Lernprotokoll: jede Bewertung eine unveränderliche Zeile (ADR 0008). Ohne Fremdschlüssel auf cards,
-- damit eine Bewertung auch ankommt, wenn ihre Karte inzwischen gelöscht ist; das Protokoll bleibt
-- vollständig, aus ihm lassen sich später persönliche Parameter für FSRS trainieren.
CREATE TABLE review_logs (
    id          uuid        PRIMARY KEY,
    user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    card_id     uuid        NOT NULL,
    rating      smallint    NOT NULL CHECK (rating BETWEEN 1 AND 4),
    method      text        NOT NULL CHECK (method IN ('flashcard', 'typing', 'cloze', 'listening')),
    reviewed_at timestamptz NOT NULL,
    -- Tag der Bewertung in der Zone des Profils, wie bei Ereignissen.
    local_day   date        NOT NULL,
    duration_ms integer     CHECK (duration_ms BETWEEN 0 AND 3600000),
    received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_logs_user_idx ON review_logs (user_id);

CREATE FUNCTION forbid_review_update() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    RAISE EXCEPTION 'review_logs sind unveränderlich: % kann nicht geändert werden', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER review_logs_are_immutable
    BEFORE UPDATE ON review_logs
    FOR EACH ROW EXECUTE FUNCTION forbid_review_update();

-- Löschvermerke wie in V1, auch für Zeilen, die per Kaskade mit ihrer Sprache verschwinden.
DO $$
DECLARE target text;
BEGIN
    FOREACH target IN ARRAY ARRAY['languages', 'vocab_templates', 'vocab_entries', 'cards'] LOOP
        EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION record_tombstone()',
                       target || '_leave_tombstone', target);
        EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION forbid_resurrection()',
                       target || '_stay_deleted', target);
    END LOOP;
END $$;
