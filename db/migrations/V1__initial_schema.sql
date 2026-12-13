-- V1: Grundschema für das MVP (E5, R1).
-- Jede Tabelle mit Nutzerdaten trägt user_id und hängt am Konto: Eine Kontolöschung
-- entfernt alle Daten (E7). IDs sind UUIDv7 und entstehen auf dem Gerät.
-- Sprachtabellen und Row Level Security folgen mit den Roadmap-Schritten 2 und 6.
--
-- Verweise zwischen Zeilen laufen über (id, user_id). So kann eine Zeile nie auf die
-- Zeile eines anderen Kontos zeigen, auch wenn deren ID bekannt ist. Optionale Verweise
-- nutzen ON DELETE SET NULL (spalte), das ab PostgreSQL 15 nur die Verweisspalte leert.
--
-- Tabellen mit einfachen Feldern (Konfliktregel fields-lww) tragen field_versions: je Feld
-- oder Feldgruppe den Stempel der letzten Änderung (E9, ADR 0011). Löschungen hinterlassen
-- Löschvermerke (E13, ADR 0015); beides steht am Ende dieser Datei.

-- IANA-Zeitzone wie Europe/Berlin oder UTC. Offsets wie +01:00 gelten nicht, weil sie keine
-- Sommerzeit kennen. Unbekannte Namen ergeben false statt eines Fehlers (E12).
CREATE FUNCTION is_time_zone(name text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE AS
$$
BEGIN
    IF name !~ '^(UTC|[A-Za-z]+(/[A-Za-z0-9_+-]+)+)$' THEN
        RETURN false;
    END IF;
    PERFORM '2000-01-01 00:00:00+00'::timestamptz AT TIME ZONE name;
    RETURN true;
EXCEPTION WHEN invalid_parameter_value THEN
    RETURN false;
END;
$$;

-- Die ID erzeugt der Server als UUIDv7; das Profil nutzt dieselbe ID.
CREATE TABLE users (
    id                    uuid        PRIMARY KEY,
    status                text        NOT NULL DEFAULT 'active'
                                      CHECK (status IN ('active', 'deletion_requested')),
    deletion_requested_at timestamptz,
    -- Gescheiterte Versuche der endgültigen Löschung (ADR 0017); sie gehen mit dem Konto.
    purge_attempts        integer     NOT NULL DEFAULT 0 CHECK (purge_attempts >= 0),
    last_purge_failure_at timestamptz,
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

-- Ein Profil je Konto mit der ID des Kontos: Legen zwei Geräte es gleichzeitig an, schreiben
-- beide dieselbe Zeile, und die Felder werden zusammengeführt (E9).
CREATE TABLE profiles (
    id             uuid        PRIMARY KEY,
    user_id        uuid        NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    display_name   text        CHECK (char_length(display_name) <= 80),
    timezone       text        NOT NULL DEFAULT 'Europe/Berlin' CHECK (is_time_zone(timezone)),
    app_locale     text        NOT NULL DEFAULT 'de',
    settings       jsonb       NOT NULL DEFAULT '{}'::jsonb,
    field_versions jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT profiles_id_is_user CHECK (id = user_id)
);

-- Was das Gerät selbst schreibt. Den Sync-Zustand führt der Server in device_sync_states,
-- mit seiner eigenen Uhr (E13).
CREATE TABLE devices (
    id             uuid        PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    platform       text        NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
    push_token     text,
    field_versions jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user_idx ON devices (user_id);

CREATE TABLE campaigns (
    id         uuid        PRIMARY KEY,
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    stat       text        CHECK (stat IN ('DEV', 'FIT', 'LNG', 'KNW', 'GRW')),
    field_versions jsonb   NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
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
    field_versions jsonb    NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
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
    due_at          timestamptz,
    due_tz          text,
    recurrence_rule text,
    tags            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags) = 'array'),
    payload         jsonb       NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    payload_version integer     NOT NULL,
    field_versions  jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT quests_payload_version_matches CHECK (payload_version = (payload ->> 'v')::integer),
    -- Fälligkeit (E12, ADR 0014): ganztägig nur due_on; ein Termin hat Zeitpunkt, IANA-Zone und
    -- als due_on den Tag des Termins in dieser Zone. Die drei Felder ändern sich nur gemeinsam.
    CONSTRAINT quests_due_shape CHECK ((due_at IS NULL) = (due_tz IS NULL) AND (due_at IS NULL OR due_on IS NOT NULL)),
    CONSTRAINT quests_due_zone CHECK (CASE
        WHEN due_tz IS NULL THEN true
        WHEN NOT is_time_zone(due_tz) THEN false
        ELSE due_on = (due_at AT TIME ZONE due_tz)::date
    END),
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
    field_versions  jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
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
    field_versions jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(field_versions) = 'object'),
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

-- Löschvermerke (E13, ADR 0015). Eine gelöschte Zeile hinterlässt einen Vermerk, damit ein
-- verspäteter Upload eines anderen Geräts sie nicht zurückbringt. Nur der Server schreibt sie;
-- Geräte bekommen sie nicht. Eine ausdrückliche Wiederherstellung entfernt den Vermerk und
-- legt die Zeile in derselben Transaktion neu an.
CREATE TABLE tombstones (
    table_name text        NOT NULL,
    row_id     uuid        NOT NULL,
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    deleted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (table_name, row_id)
);
CREATE INDEX tombstones_user_idx ON tombstones (user_id, deleted_at);

-- Läuft auch für Zeilen, die über ON DELETE CASCADE mitgelöscht werden, etwa Schritte einer Quest.
-- Bei einer Kontolöschung ist das Konto schon weg; dann braucht es keine Vermerke mehr.
CREATE FUNCTION record_tombstone() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    IF EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) THEN
        INSERT INTO tombstones (table_name, row_id, user_id)
        VALUES (TG_TABLE_NAME, OLD.id, OLD.user_id)
        ON CONFLICT (table_name, row_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION forbid_resurrection() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    IF EXISTS (SELECT 1 FROM tombstones WHERE table_name = TG_TABLE_NAME AND row_id = NEW.id) THEN
        RAISE EXCEPTION '%: Zeile % ist gelöscht; nur eine ausdrückliche Wiederherstellung bringt sie zurück',
            TG_TABLE_NAME, NEW.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- Jede Tabelle mit field_versions bekommt beide Trigger; db/tests/v1_sync.sql prüft das.
DO $$
DECLARE target text;
BEGIN
    FOREACH target IN ARRAY ARRAY['profiles', 'devices', 'campaigns', 'missions', 'quests', 'quest_items', 'notes'] LOOP
        EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION record_tombstone()',
                       target || '_leave_tombstone', target);
        EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION forbid_resurrection()',
                       target || '_stay_deleted', target);
    END LOOP;
END $$;

-- Sync-Zustand je Gerät, nur vom Server geschrieben und mit Serverzeit (E13). Ein Gerät meldet
-- sich beim Abholen des Sync-Tokens; ohne Fremdschlüssel auf devices, weil die Zeile dort
-- erst mit dem ersten Upload entsteht.
CREATE TABLE device_sync_states (
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    device_id       uuid        NOT NULL,
    first_seen_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    last_drained_at timestamptz,
    -- Hinweis nach 150 Tagen ohne Kontakt; endet, sobald sich das Gerät wieder meldet.
    expiry_warned_at timestamptz,
    revoked_at      timestamptz,
    revoke_reason   text        CHECK (revoke_reason IN ('signed_out', 'removed', 'inactive', 'account_deleted')),
    PRIMARY KEY (user_id, device_id),
    CONSTRAINT device_sync_states_revocation CHECK ((revoked_at IS NULL) = (revoke_reason IS NULL))
);

-- Meldet, ob ein Gerät abgemeldet ist. Ein Gerät ohne Kontakt seit max_idle wird dabei ausgemustert
-- (E13-Auflage): Kontakt und Upload prüfen die 180-Tage-Regel selbst, sie hängt nicht am Lauf der
-- Wartungsaufgabe. Ein abgelaufenes Gerät kommt so nie mit alten Uploads zurück in den Sync.
CREATE FUNCTION device_is_revoked(p_user_id uuid, p_device_id uuid,
                                  max_idle interval DEFAULT interval '180 days') RETURNS boolean
    LANGUAGE plpgsql AS
$$
BEGIN
    UPDATE device_sync_states
    SET revoked_at = now(), revoke_reason = 'inactive'
    WHERE user_id = p_user_id AND device_id = p_device_id
      AND revoked_at IS NULL AND last_seen_at < now() - max_idle;
    RETURN EXISTS (SELECT 1 FROM device_sync_states
                   WHERE user_id = p_user_id AND device_id = p_device_id AND revoked_at IS NOT NULL);
END;
$$;

-- Vermerkt den Kontakt eines Geräts. Ist seine Upload-Queue leer, gilt sie ab jetzt als
-- übertragen (last_drained_at). Liefert false für abgemeldete oder abgelaufene Geräte und ändert dann nichts.
CREATE FUNCTION touch_device(p_user_id uuid, p_device_id uuid, p_pending_uploads integer) RETURNS boolean
    LANGUAGE plpgsql AS
$$
DECLARE
    drained timestamptz := CASE WHEN p_pending_uploads = 0 THEN now() END;
BEGIN
    IF device_is_revoked(p_user_id, p_device_id) THEN
        RETURN false;
    END IF;
    INSERT INTO device_sync_states AS state (user_id, device_id, last_drained_at)
    VALUES (p_user_id, p_device_id, drained)
    ON CONFLICT (user_id, device_id) DO UPDATE
        SET last_seen_at = now(),
            last_drained_at = coalesce(drained, state.last_drained_at),
            expiry_warned_at = NULL
        WHERE state.revoked_at IS NULL;
    RETURN NOT EXISTS (SELECT 1 FROM device_sync_states
                       WHERE user_id = p_user_id AND device_id = p_device_id AND revoked_at IS NOT NULL);
END;
$$;

-- Ein Vermerk darf erst weg, wenn er alt genug ist und jedes aktive Gerät des Kontos danach
-- eine leere Upload-Queue gemeldet hat. Dann kann kein Gerät die Zeile mehr zurückbringen.
-- Läuft regelmäßig als Wartungsaufgabe.
CREATE FUNCTION purge_tombstones(min_age interval DEFAULT interval '30 days') RETURNS integer
    LANGUAGE sql AS
$$
    WITH purged AS (
        DELETE FROM tombstones t
        WHERE t.deleted_at < now() - min_age
          AND NOT EXISTS (
              SELECT 1 FROM device_sync_states d
              WHERE d.user_id = t.user_id
                AND d.revoked_at IS NULL
                AND (d.last_drained_at IS NULL OR d.last_drained_at <= t.deleted_at))
        RETURNING 1)
    SELECT count(*)::integer FROM purged;
$$;

-- Nach warn_after ohne Kontakt bekommt ein Gerät einen Hinweis auf seinen Ablauf (E13-Auflage). Die Funktion
-- vermerkt ihn einmalig und liefert, wen die Wartungsaufgabe benachrichtigen soll: das Gerät per Push, sobald
-- es Push gibt, und die anderen Geräte des Kontos über die Geräteverwaltung.
CREATE FUNCTION mark_expiring_devices(warn_after interval DEFAULT interval '150 days',
                                      expire_after interval DEFAULT interval '180 days')
    RETURNS TABLE (user_id uuid, device_id uuid, expires_at timestamptz)
    LANGUAGE sql AS
$$
    UPDATE device_sync_states AS state
    SET expiry_warned_at = now()
    WHERE state.revoked_at IS NULL AND state.expiry_warned_at IS NULL AND state.last_seen_at < now() - warn_after
    RETURNING state.user_id, state.device_id, state.last_seen_at + expire_after;
$$;

-- Ein Gerät ohne Kontakt seit max_idle gilt als verloren und wird ausgemustert: Es darf nichts
-- mehr hochladen und hält keine Vermerke mehr fest. Die Wartungsaufgabe räumt so alle auf einmal auf;
-- meldet sich ein Gerät vorher, mustert device_is_revoked es aus. Es lädt dann alles neu; noch nicht
-- übertragene Änderungen lädt es nicht hoch, sondern sichert sie zum Export (E10, ADR 0012).
CREATE FUNCTION retire_inactive_devices(max_idle interval DEFAULT interval '180 days') RETURNS integer
    LANGUAGE sql AS
$$
    WITH retired AS (
        UPDATE device_sync_states
        SET revoked_at = now(), revoke_reason = 'inactive'
        WHERE revoked_at IS NULL AND last_seen_at < now() - max_idle
        RETURNING 1)
    SELECT count(*)::integer FROM retired;
$$;

-- Korrigierte Zeitstempel (E9-Auflage, ADR 0011). Der Server ändert nur den Stempel, nie den Inhalt, und hält
-- jede Korrektur fest. Derselbe ursprüngliche Stempel bekommt immer dieselbe Korrektur, damit ein wiederholter
-- Upload denselben Stand ergibt; Korrekturen eines Geräts steigen streng an.
CREATE TABLE stamp_corrections (
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    original_stamp  text        NOT NULL,
    table_name      text        NOT NULL,
    row_id          uuid        NOT NULL,
    device_id       uuid        NOT NULL,
    corrected_stamp text        NOT NULL,
    corrected_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, original_stamp, table_name, row_id)
);
CREATE INDEX stamp_corrections_device_idx ON stamp_corrections (user_id, device_id, corrected_stamp);
