package app.shinka.domain.sync;

import java.util.Map;

/**
 * Bestimmt, gegen welches Schema die Nutzlast einer Zeile geprüft wird:
 * {@code quests} nach {@code lens}, {@code quest_items} nach {@code kind},
 * {@code events} nach {@code type}, jeweils mit der Version {@code payload.v}.
 *
 * <p>Art und Nutzlast gehören zusammen: Eine neue Zeile bringt beide mit, und ein
 * PATCH ändert die Art nie ohne passende Nutzlast. Sonst stünde etwa eine
 * Fitness-Nutzlast unter {@code lens = 'dev'}.
 */
public sealed interface PayloadTarget {

    /** Die Operation trägt keine geprüfte Nutzlast. */
    record None() implements PayloadTarget {
    }

    record Schema(String id) implements PayloadTarget {
    }

    record Invalid(String reason) implements PayloadTarget {
    }

    static PayloadTarget resolve(OpType op, String table, Map<String, Object> data) {
        String discriminator = switch (table) {
            case "quests" -> "lens";
            case "quest_items" -> "kind";
            case "events" -> "type";
            default -> null;
        };
        if (discriminator == null || op == OpType.DELETE) {
            return new None();
        }
        if (!data.containsKey("payload")) {
            if (op == OpType.PUT) {
                return new Invalid("Neue Zeile ohne Nutzlast");
            }
            if (data.containsKey(discriminator)) {
                return new Invalid(discriminator + " ändert sich nur zusammen mit einer passenden Nutzlast");
            }
            return new None();
        }
        String prefix = switch (table) {
            case "quests" -> "quest";
            case "quest_items" -> "item";
            default -> "event";
        };
        if (!(data.get(discriminator) instanceof String family) || family.isBlank()) {
            // Ein PATCH der Nutzlast muss die Art mitschicken; die App ergänzt sie beim Upload.
            return new Invalid("Nutzlast ohne Feld " + discriminator);
        }
        if (!(data.get("payload") instanceof Map<?, ?> payload)) {
            return new Invalid("Nutzlast ist kein Objekt");
        }
        if (!(payload.get("v") instanceof Number version) || version.doubleValue() != version.intValue()) {
            return new Invalid("Nutzlast ohne ganzzahlige Version v");
        }
        return new Schema(prefix + "." + family + ".v" + version.intValue());
    }
}
