package app.shinka.domain.sync;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Baut Quest-Operationen mit Stempeln für die Tests der Zusammenführung und der Löschvermerke. */
final class QuestUploads {

    static final Instant NOW = Instant.parse("2026-12-08T17:00:00Z");
    static final String PHONE = "0193a5b0-7c00-7000-8000-00000000d001";
    static final String LAPTOP = "0193a5b0-7c00-7000-8000-00000000d002";
    static final String TABLET = "0193a5b0-7c00-7000-8000-00000000d003";
    static final long MINUTE = 60_000L;
    static final long HOUR = 60 * MINUTE;
    static final long DAY = 24 * HOUR;

    private QuestUploads() {
    }

    /** Stempel relativ zur Serverzeit der Tests. */
    static String stamp(long offsetMs, int counter, String device) {
        return new FieldStamp(NOW.toEpochMilli() + offsetMs, counter, device).text();
    }

    static Map<String, String> all(String stamp) {
        return Map.of(FieldGroups.ROW_KEY, stamp);
    }

    static Map<String, Object> newQuest(UUID user) {
        Map<String, Object> data = new HashMap<>();
        data.put("user_id", user.toString());
        data.put("title", "Push Day");
        data.put("status", "open");
        data.put("priority", 0);
        data.put("lens", "fitness");
        data.put("payload", Map.of("v", 1, "plannedDurationMinutes", 60));
        return data;
    }

    static UploadOperation put(UUID id, Map<String, Object> data, Map<String, String> versions) {
        return withVersions(OpType.PUT, id, data, versions);
    }

    static UploadOperation patch(UUID id, Map<String, Object> fields, Map<String, String> versions) {
        return withVersions(OpType.PATCH, id, fields, versions);
    }

    static UploadOperation delete(UUID id) {
        return new UploadOperation(OpType.DELETE, "quests", id, Map.of());
    }

    /** Werte dürfen {@code null} sein, etwa beim Wechsel vom Termin zur ganztägigen Aufgabe. */
    static Map<String, Object> fields(Object... keysAndValues) {
        Map<String, Object> fields = new HashMap<>();
        for (int index = 0; index < keysAndValues.length; index += 2) {
            fields.put((String) keysAndValues[index], keysAndValues[index + 1]);
        }
        return fields;
    }

    private static UploadOperation withVersions(OpType op, UUID id, Map<String, Object> data,
            Map<String, String> versions) {
        Map<String, Object> copy = new HashMap<>(data);
        copy.put("field_versions", versions);
        return new UploadOperation(op, "quests", id, copy);
    }
}
