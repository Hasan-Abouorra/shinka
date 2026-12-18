package app.shinka.domain.sync;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Felder, die sich nur gemeinsam ändern und einen Stempel teilen (E9, E12), und Spalten
 * ohne eigenen Stempel. Muss {@code contracts/generated/field-groups.properties} und
 * {@code stamps.*} in {@code sync-protocol.properties} entsprechen.
 */
public final class FieldGroups {

    /** Schlüssel in {@code field_versions} für einen Stempel, der für alle geschriebenen Felder gilt. */
    public static final String ROW_KEY = "*";

    /** Schlüssel, Besitz und Werte, die der Server pflegt. */
    public static final List<String> UNSTAMPED = List.of(
            "id", "user_id", "field_versions", "created_at", "updated_at", "payload_version");

    private static final Map<String, Map<String, List<String>>> GROUPS = Map.of(
            "quests", Map.of(
                    "due", List.of("due_on", "due_at", "due_tz"),
                    "payload", List.of("lens", "payload")),
            "quest_items", Map.of(
                    "payload", List.of("kind", "payload")));

    private FieldGroups() {
    }

    /** Unter welchem Schlüssel der Stempel eines Feldes steht: Gruppe oder das Feld selbst. */
    public static String stampKeyOf(String table, String field) {
        for (Map.Entry<String, List<String>> group : GROUPS.getOrDefault(table, Map.of()).entrySet()) {
            if (group.getValue().contains(field)) {
                return group.getKey();
            }
        }
        return field;
    }

    /** Felder hinter einem Stempelschlüssel; für ein einfaches Feld nur dieses. */
    public static List<String> fieldsOf(String table, String stampKey) {
        return GROUPS.getOrDefault(table, Map.of()).getOrDefault(stampKey, List.of(stampKey));
    }

    public static boolean isGroup(String table, String stampKey) {
        return GROUPS.getOrDefault(table, Map.of()).containsKey(stampKey);
    }

    /** Textform wie im Vertrag: {@code tabelle.gruppe=feld,feld}. */
    public static Map<String, String> asProperties() {
        Map<String, String> result = new TreeMap<>();
        GROUPS.forEach((table, groups) -> groups.forEach(
                (group, fields) -> result.put(table + "." + group, String.join(",", fields))));
        return result;
    }
}
