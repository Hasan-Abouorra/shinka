package app.shinka.domain.sync;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

/**
 * Welche Felder eine PUT- oder PATCH-Operation schreibt und mit welchem Stempel (E9).
 *
 * <ul>
 *   <li>Spalten aus {@link FieldGroups#UNSTAMPED} schreibt der Server selbst; sie zählen nicht.</li>
 *   <li>Felder einer Gruppe teilen einen Stempel. Ein PATCH muss die Gruppe vollständig senden,
 *       sonst könnten Werte zweier Geräte gemischt werden. Bei PUT fehlen Spalten mit {@code null},
 *       deshalb gelten fehlende Felder einer Gruppe dort als {@code null}.</li>
 *   <li>Jeder Stempelschlüssel braucht einen gültigen Stempel, eigen oder über {@link FieldGroups#ROW_KEY}.</li>
 * </ul>
 */
final class FieldWrites {

    private FieldWrites() {
    }

    /**
     * Felder hinter einem Stempelschlüssel und ihr Stempel nach der Begrenzung durch {@link StampClock};
     * {@code corrected} sagt, ob der Server ihn zurückgesetzt hat.
     */
    record Write(String stampKey, Map<String, Object> fields, FieldStamp stamp, boolean corrected) {
    }

    sealed interface Outcome permits Valid, Invalid {
    }

    record Valid(List<Write> writes) implements Outcome {
    }

    record Invalid(String reason) implements Outcome {
    }

    static Outcome of(UploadOperation operation, StampClock clock) {
        String table = operation.table();
        Map<String, Map<String, Object>> byKey = new TreeMap<>();
        operation.data().forEach((field, value) -> {
            if (!FieldGroups.UNSTAMPED.contains(field)) {
                byKey.computeIfAbsent(FieldGroups.stampKeyOf(table, field), key -> new LinkedHashMap<>()).put(field, value);
            }
        });
        for (Map.Entry<String, Map<String, Object>> entry : byKey.entrySet()) {
            List<String> group = FieldGroups.fieldsOf(table, entry.getKey());
            List<String> missing = group.stream().filter(field -> !entry.getValue().containsKey(field)).toList();
            if (missing.isEmpty()) {
                continue;
            }
            if (operation.op() == OpType.PATCH) {
                return new Invalid("Feldgruppe " + entry.getKey() + " ist unvollständig; "
                        + String.join(", ", group) + " ändern sich nur gemeinsam");
            }
            missing.forEach(field -> entry.getValue().put(field, null));
        }
        if (byKey.isEmpty()) {
            return new Valid(List.of());
        }
        if (!(operation.data().get("field_versions") instanceof Map<?, ?> versions)) {
            return new Invalid("field_versions fehlt; jede Feldänderung braucht einen Stempel");
        }
        List<Write> writes = new ArrayList<>();
        for (Map.Entry<String, Map<String, Object>> entry : byKey.entrySet()) {
            Object text = versions.containsKey(entry.getKey())
                    ? versions.get(entry.getKey())
                    : versions.get(FieldGroups.ROW_KEY);
            Optional<FieldStamp> stamp = FieldStamp.parse(text);
            if (stamp.isEmpty()) {
                return new Invalid("Stempel für " + entry.getKey() + " fehlt oder ist ungültig");
            }
            FieldStamp normalized = clock.normalize(stamp.get(), operation.table(), operation.id());
            writes.add(new Write(entry.getKey(), Collections.unmodifiableMap(entry.getValue()), normalized,
                    !normalized.equals(stamp.get())));
        }
        return new Valid(List.copyOf(writes));
    }
}
