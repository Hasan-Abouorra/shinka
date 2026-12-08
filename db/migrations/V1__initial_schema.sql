-- V1: Grundschema für das MVP (E5, R1).
-- Jede Tabelle mit Nutzerdaten trägt user_id und hängt am Konto: Eine Kontolöschung
-- entfernt alle Daten (E7). IDs sind UUIDv7 und entstehen auf dem Gerät.
-- Sprachtabellen und Row Level Security folgen mit den Roadmap-Schritten 2 und 6.
--
-- Verweise zwischen Zeilen laufen über (id, user_id). So kann eine Zeile nie auf die
-- Zeile eines anderen Kontos zeigen, auch wenn deren ID bekannt ist. Optionale Verweise
-- nutzen ON DELETE SET NULL (spalte), das ab PostgreSQL 15 nur die Verweisspalte leert.

CREATE TABLE users (
    id                    uuid        PRIMARY KEY,
    status                text        NOT NULL DEFAULT 'active'
                                      CHECK (status IN ('active', 'deletion_requested')),
    deletion_requested_at timestamptz,
    created_at            timestamptz NOT NULL DEFAULT now()
);

-- Ordnet Konten beim Anmeldedienst der eigenen Nutzer-ID zu (E2).
CREATE TABLE identities (
    provider   text        NOT NULL,
    subject    text        NOT NULL,
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user_idx ON identities (user_id);

CREATE TABLE profiles (
    id           uuid        PRIMARY KEY,
    user_id      uuid        NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    display_name text        CHECK (char_length(display_name) <= 80),
    timezone     text        NOT NULL DEFAULT 'Europe/Berlin',
    app_locale   text        NOT NULL DEFAULT 'de',
    settings     jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (
    id           uuid        PRIMARY KEY,
    user_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    platform     text        NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
    push_token   text,
    last_sync_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user_idx ON devices (user_id);

CREATE TABLE campaigns (
    id         uuid        PRIMARY KEY,
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    stat       text        CHECK (stat IN ('DEV', 'FIT', 'LNG', 'KNW', 'GRW')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, user_id)
);
CREATE INDEX campaigns_user_idx ON campaigns (user_id);

CREATE TABLE missions (
    id          uuid        PRIMARY KEY,
    user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    campaign_id uuid,
    title       text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    status      text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'archived')),
    due_on      date,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, user_id),
    FOREIGN KEY (campaign_id, user_id) REFERENCES campaigns (id, user_id) ON DELETE SET NULL (campaign_id)
);
CREATE INDEX missions_user_idx ON missions (user_id);

-- Gemeinsames Kernschema mit versionierter Lens-Nutzlast (R2).
-- Welche Lenses und Elementarten es gibt, entscheidet allein der Katalog in @shinka/lenses:
-- Der Server nimmt nur Nutzlasten an, für die ein exportiertes Schema existiert. Die Datenbank
-- prüft deshalb nur die Form der Namen; eine neue Lens braucht keine Migration.
CREATE TABLE quests (
    id              uuid        PRIMARY KEY,
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    mission_id      uuid,
    title           text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    lens            text        NOT NULL CHECK (lens ~ '^[a-z][a-z0-9_]*$'),
    status          text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'archived')),
    priority        smallint    NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 3),
    due_on          date,
    recurrence_rule text,
    tags            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags) = 'array'),
    payload         jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    payload_version integer     NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT quests_payload_version_matches CHECK (payload_version = (payload ->> 'v')::integer),
    UNIQUE (id, user_id),
    FOREIGN KEY (mission_id, user_id) REFERENCES missions (id, user_id) ON DELETE SET NULL (mission_id)
);
CREATE INDEX quests_user_idx ON quests (user_id);

-- Schritte, Sätze und Quellen als eigene Zeilen, damit zwei Geräte sich ergänzen (R1).
CREATE TABLE quest_items (
    id              uuid        PRIMARY KEY,
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    quest_id        uuid        NOT NULL,
    kind            text        NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_]*$'),
    position        integer     NOT NULL DEFAULT 0,
    done            boolean     NOT NULL DEFAULT false,
    payload         jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    payload_version integer     NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT quest_items_payload_version_matches CHECK (payload_version = (payload ->> 'v')::integer),
    UNIQUE (id, user_id),
    FOREIGN KEY (quest_id, user_id) REFERENCES quests (id, user_id) ON DELETE CASCADE
);
CREATE INDEX quest_items_user_idx ON quest_items (user_id);
CREATE INDEX quest_items_quest_idx ON quest_items (quest_id);

CREATE TABLE notes (
    id             uuid        PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    quest_id       uuid,
    source_item_id uuid,
    body           text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 10000),
    page           text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (quest_id, user_id) REFERENCES quests (id, user_id) ON DELETE SET NULL (quest_id),
    FOREIGN KEY (source_item_id, user_id) REFERENCES quest_items (id, user_id) ON DELETE SET NULL (source_item_id)
);
CREATE INDEX notes_user_idx ON notes (user_id);

-- Fachliche Ereignisse: nur anhängen, nie ändern (R1).
-- Doppelte IDs und belegte fachliche Schlüssel verhindert die Datenbank selbst.
CREATE TABLE events (
    id          uuid        PRIMARY KEY,
    user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type        text        NOT NULL,
    occurred_at timestamptz NOT NULL,
    local_day   date        NOT NULL,
    dedup_key   text,
    payload     jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_user_day_idx ON events (user_id, local_day);
CREATE UNIQUE INDEX events_dedup_key_uq ON events (user_id, dedup_key) WHERE dedup_key IS NOT NULL;

CREATE FUNCTION forbid_event_update() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    RAISE EXCEPTION 'events sind unveränderlich: % kann nicht geändert werden', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER events_are_immutable
    BEFORE UPDATE ON events
    FOR EACH ROW EXECUTE FUNCTION forbid_event_update();

-- Abgelehnte Operationen; nur der Server schreibt, die App zeigt sie an.
CREATE TABLE upload_errors (
    id         uuid        PRIMARY KEY,
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    op_type    text        NOT NULL CHECK (op_type IN ('PUT', 'PATCH', 'DELETE')),
    table_name text        NOT NULL,
    row_id     uuid        NOT NULL,
    reason     text        NOT NULL,
    data       jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX upload_errors_user_idx ON upload_errors (user_id);
