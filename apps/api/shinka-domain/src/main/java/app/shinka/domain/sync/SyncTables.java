package app.shinka.domain.sync;

import static app.shinka.domain.sync.SyncPolicy.APPEND_ONLY;
import static app.shinka.domain.sync.SyncPolicy.FIELDS_LWW;
import static app.shinka.domain.sync.SyncPolicy.LOCAL_ONLY;
import static app.shinka.domain.sync.SyncPolicy.SERVER_MANAGED;
import static java.util.Map.entry;

import java.util.Map;
import java.util.Optional;

/** Konfliktregel je Tabelle. Muss {@code contracts/generated/sync-policies.properties} entsprechen. */
public final class SyncTables {

    private static final Map<String, SyncPolicy> POLICIES = Map.ofEntries(
            entry("users", SERVER_MANAGED),
            entry("identities", SERVER_MANAGED),
            entry("profiles", FIELDS_LWW),
            entry("devices", FIELDS_LWW),
            entry("campaigns", FIELDS_LWW),
            entry("missions", FIELDS_LWW),
            entry("quests", FIELDS_LWW),
            entry("quest_items", FIELDS_LWW),
            entry("notes", FIELDS_LWW),
            entry("note_links", FIELDS_LWW),
            entry("languages", FIELDS_LWW),
            entry("vocab_templates", FIELDS_LWW),
            entry("vocab_entries", FIELDS_LWW),
            entry("cards", FIELDS_LWW),
            entry("card_states", LOCAL_ONLY),
            entry("review_logs", APPEND_ONLY),
            entry("events", APPEND_ONLY),
            entry("adaptations", FIELDS_LWW),
            entry("upload_errors", SERVER_MANAGED),
            entry("tombstones", SERVER_MANAGED),
            entry("device_sync_states", SERVER_MANAGED),
            entry("stamp_corrections", SERVER_MANAGED));

    /**
     * Verweise, die beim Hochladen ins Leere zeigen dürfen (ADR 0037, Punkt 11): Fehlt das Ziel für das Konto,
     * speichert der Server {@code NULL}, so wie die Datenbank sie beim Löschen des Ziels leert
     * ({@code ON DELETE SET NULL} in V1). Alle anderen Verweise lehnt er weiter ab.
     */
    private static final Map<String, Map<String, String>> DETACHABLE = Map.of(
            "quests", Map.of("mission_id", "missions"),
            "missions", Map.of("campaign_id", "campaigns"));

    private SyncTables() {
    }

    public static Optional<SyncPolicy> policyOf(String table) {
        return Optional.ofNullable(POLICIES.get(table));
    }

    /** Spalte → Zieltabelle der Verweise einer Tabelle, die auf {@code NULL} fallen dürfen. */
    public static Map<String, String> detachableReferencesOf(String table) {
        return DETACHABLE.getOrDefault(table, Map.of());
    }

    public static Map<String, SyncPolicy> all() {
        return POLICIES;
    }
}
