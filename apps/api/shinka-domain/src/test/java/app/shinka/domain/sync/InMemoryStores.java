package app.shinka.domain.sync;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Einfache Fakes der Ports für Unit-Tests ohne Datenbank. */
final class InMemoryStores implements RowStore, EventStore, PayloadValidator, UploadErrorLog {

    record Row(UUID userId, Map<String, Object> data) {
    }

    final Map<String, Map<UUID, Row>> rows = new HashMap<>();
    final Map<UUID, Map<String, Object>> events = new LinkedHashMap<>();
    final Set<String> dedupKeys = new HashSet<>();
    final List<String> errors = new ArrayList<>();
    final Set<String> knownSchemas = new HashSet<>(Set.of(
            "quest.fitness.v1", "quest.dev.v1", "item.set.v1", "event.quest.completed.v1",
            "event.language.card_reviewed.v1"));

    @Override
    public boolean upsert(String table, UUID id, UUID userId, Map<String, Object> data) {
        Map<UUID, Row> tableRows = rows.computeIfAbsent(table, ignored -> new HashMap<>());
        Row existing = tableRows.get(id);
        if (existing != null && !existing.userId().equals(userId)) {
            return false;
        }
        tableRows.put(id, new Row(userId, new LinkedHashMap<>(data)));
        return true;
    }

    @Override
    public boolean patch(String table, UUID id, UUID userId, Map<String, Object> fields) {
        Row existing = rows.getOrDefault(table, Map.of()).get(id);
        if (existing == null || !existing.userId().equals(userId)) {
            return false;
        }
        existing.data().putAll(fields);
        return true;
    }

    @Override
    public void delete(String table, UUID id, UUID userId) {
        Map<UUID, Row> tableRows = rows.getOrDefault(table, new HashMap<>());
        Row existing = tableRows.get(id);
        if (existing != null && existing.userId().equals(userId)) {
            tableRows.remove(id);
        }
    }

    @Override
    public AppendResult append(String table, UUID id, UUID userId, String dedupKey, Map<String, Object> data) {
        if (events.containsKey(id)) {
            return AppendResult.DUPLICATE_ID;
        }
        if (dedupKey != null && !dedupKeys.add(userId + "|" + dedupKey)) {
            return AppendResult.DUPLICATE_KEY;
        }
        events.put(id, data);
        return AppendResult.APPENDED;
    }

    @Override
    public Optional<String> validate(String schemaId, Object payload) {
        if (!knownSchemas.contains(schemaId)) {
            return Optional.of("unbekanntes Schema " + schemaId);
        }
        if (payload instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get("invalid"))) {
            return Optional.of("Testnutzlast ist als ungültig markiert");
        }
        return Optional.empty();
    }

    @Override
    public void record(UUID userId, UploadOperation operation, String reason) {
        errors.add(operation.table() + ":" + operation.id() + ":" + reason);
    }
}
