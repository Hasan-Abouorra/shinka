package app.shinka.domain.sync;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Einfache Fakes der Ports für Unit-Tests ohne Datenbank. Sie verhalten sich wie die Trigger
 * in PostgreSQL: Eine Löschung hinterlässt einen Vermerk, und Einfügen gegen einen Vermerk scheitert.
 */
final class InMemoryStores implements RowStore, TombstoneStore, EventStore, PayloadValidator, UploadErrorLog,
        DeviceRegistry, AccountGate, StampCorrections {

    record Row(UUID userId, Map<String, Object> data, Map<String, FieldStamp> versions) {
    }

    final Map<String, Map<UUID, Row>> rows = new HashMap<>();
    final Map<String, UUID> tombstones = new HashMap<>();
    final Set<UUID> revokedDevices = new HashSet<>();
    final Set<UUID> lockedAccounts = new HashSet<>();
    final List<Correction> corrections = new ArrayList<>();
    /** Titel, bei denen der Speicher ablehnt, wie eine verletzte Prüfung in PostgreSQL. */
    final Set<String> rejectedTitles = new HashSet<>();
    final Map<UUID, Map<String, Object>> events = new LinkedHashMap<>();
    final Set<String> dedupKeys = new HashSet<>();
    final List<String> errors = new ArrayList<>();
    final Set<String> knownSchemas = new HashSet<>(Set.of(
            "quest.fitness.v1", "quest.dev.v1", "item.set.v1", "event.quest.completed.v1",
            "event.language.card_reviewed.v1", "vocab.template.v1", "vocab.entry.v1"));

    /** Alle Ports aus diesem Speicher, ohne Sicherungspunkte. */
    UploadPorts ports() {
        return new UploadPorts(this, this, this, this, this, this, this, this, OperationBoundary.DIRECT);
    }

    @Override
    public boolean isActive(UUID userId) {
        return !lockedAccounts.contains(userId);
    }

    @Override
    public Optional<FieldStamp> find(UUID userId, FieldStamp original) {
        return corrections.stream()
                .filter(correction -> correction.userId().equals(userId) && correction.original().equals(original))
                .map(Correction::corrected)
                .findFirst();
    }

    @Override
    public Optional<FieldStamp> latestFor(UUID userId, String deviceId) {
        return corrections.stream()
                .filter(correction -> correction.userId().equals(userId)
                        && correction.corrected().deviceId().equals(deviceId))
                .map(Correction::corrected)
                .max(FieldStamp::compareTo);
    }

    @Override
    public void record(Correction correction) {
        boolean known = corrections.stream().anyMatch(existing -> existing.userId().equals(correction.userId())
                && existing.original().equals(correction.original()) && existing.table().equals(correction.table())
                && existing.rowId().equals(correction.rowId()));
        if (!known) {
            corrections.add(correction);
        }
    }

    private static String key(String table, UUID id) {
        return table + "|" + id;
    }

    Row row(String table, UUID id) {
        return rows.getOrDefault(table, Map.of()).get(id);
    }

    @Override
    public Optional<StoredRow> find(String table, UUID id) {
        Row row = row(table, id);
        return row == null ? Optional.empty() : Optional.of(new StoredRow(row.userId(), row.versions()));
    }

    @Override
    public boolean exists(String table, UUID id, UUID userId) {
        Row row = row(table, id);
        return row != null && row.userId().equals(userId);
    }

    private void checkConstraints(Map<String, Object> fields) {
        if (rejectedTitles.contains(fields.get("title"))) {
            throw new StoreRejection("Prüfung nicht erfüllt: quests_title_check");
        }
    }

    @Override
    public void insert(String table, UUID id, UUID userId, Map<String, Object> fields, Map<String, FieldStamp> versions) {
        checkConstraints(fields);
        if (tombstones.containsKey(key(table, id))) {
            throw new IllegalStateException("Löschvermerk vorhanden; der Trigger würde das Einfügen verhindern");
        }
        Map<UUID, Row> tableRows = rows.computeIfAbsent(table, ignored -> new HashMap<>());
        if (tableRows.containsKey(id)) {
            throw new IllegalStateException("Zeile existiert bereits");
        }
        tableRows.put(id, new Row(userId, new LinkedHashMap<>(fields), new TreeMap<>(versions)));
    }

    @Override
    public void update(String table, UUID id, UUID userId, Map<String, Object> fields, Map<String, FieldStamp> versions) {
        checkConstraints(fields);
        Row existing = row(table, id);
        if (existing == null || !existing.userId().equals(userId)) {
            throw new IllegalStateException("Nur eigene, vorhandene Zeilen lassen sich ändern");
        }
        existing.data().putAll(fields);
        existing.versions().clear();
        existing.versions().putAll(versions);
    }

    @Override
    public void delete(String table, UUID id, UUID userId) {
        Row existing = row(table, id);
        if (existing != null && existing.userId().equals(userId)) {
            rows.get(table).remove(id);
            tombstones.put(key(table, id), userId);
        }
    }

    @Override
    public Optional<UUID> ownerOf(String table, UUID id) {
        return Optional.ofNullable(tombstones.get(key(table, id)));
    }

    @Override
    public void remove(String table, UUID id, UUID userId) {
        tombstones.remove(key(table, id), userId);
    }

    /** Geräte je Konto, wie {@code device_sync_states}. */
    final Map<String, DeviceRecord> devices = new LinkedHashMap<>();
    java.time.Instant now = java.time.Instant.parse("2026-12-08T17:00:00Z");

    @Override
    public boolean isRevoked(UUID userId, UUID deviceId) {
        DeviceRecord device = devices.get(userId + "|" + deviceId);
        if (device != null && device.revokedAt() == null && device.lastSeenAt().isBefore(now.minus(Devices.EXPIRE_AFTER))) {
            device = new DeviceRecord(deviceId, device.firstSeenAt(), device.lastSeenAt(), device.expiryWarnedAt(), now,
                    RevokeReason.INACTIVE);
            devices.put(userId + "|" + deviceId, device);
        }
        return revokedDevices.contains(deviceId) || (device != null && device.revokedAt() != null);
    }

    @Override
    public boolean touch(UUID userId, UUID deviceId, int pendingUploads) {
        if (isRevoked(userId, deviceId)) {
            return false;
        }
        DeviceRecord known = devices.get(userId + "|" + deviceId);
        devices.put(userId + "|" + deviceId, new DeviceRecord(deviceId, known == null ? now : known.firstSeenAt(), now,
                null, null, null));
        return true;
    }

    @Override
    public List<DeviceRecord> list(UUID userId) {
        return devices.entrySet().stream().filter(entry -> entry.getKey().startsWith(userId + "|"))
                .map(Map.Entry::getValue).toList();
    }

    @Override
    public boolean revoke(UUID userId, UUID deviceId, RevokeReason reason) {
        DeviceRecord device = devices.get(userId + "|" + deviceId);
        if (device == null) {
            return false;
        }
        if (device.revokedAt() == null) {
            devices.put(userId + "|" + deviceId, new DeviceRecord(deviceId, device.firstSeenAt(), device.lastSeenAt(),
                    device.expiryWarnedAt(), now, reason));
        }
        return true;
    }

    @Override
    public void revokeAll(UUID userId, RevokeReason reason) {
        list(userId).forEach(device -> revoke(userId, device.deviceId(), reason));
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
