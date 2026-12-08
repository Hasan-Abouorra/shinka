package app.shinka.domain.sync;

import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Übernimmt Operationen aus der Upload-Queue nach den Konfliktregeln je Tabelle
 * (Anforderung R1, E9, E13). Rein fachlich: keine Abhängigkeit auf Spring oder Datenbank.
 *
 * <ul>
 *   <li>Jede Operation bekommt ein eigenes Ergebnis; eine abgelehnte Operation
 *       hält die übrigen nicht auf und wird über {@link UploadErrorLog} festgehalten.</li>
 *   <li>Ereignisse werden nur angehängt. Eine bekannte ID oder ein belegter fachlicher
 *       Schlüssel ergibt {@link UploadStatus#DUPLICATE} und ändert nichts.</li>
 *   <li>Den fachlichen Schlüssel rechnet der Server selbst nach.</li>
 *   <li>Einfache Felder werden je Feld oder Feldgruppe zusammengeführt: Es gewinnt der neuere
 *       Stempel, bei gleicher Zeit die größere Geräte-ID. Das Ergebnis hängt nur von den
 *       Stempeln ab, nicht von der Reihenfolge der Uploads.</li>
 *   <li>Eine Löschung hinterlässt einen Löschvermerk. Normale Uploads kommen dagegen nicht an;
 *       nur {@link #restore} stellt eine Zeile ausdrücklich wieder her.</li>
 *   <li>Jede Operation läuft in einer eigenen {@link OperationBoundary}. Lehnt der Speicher sie ab
 *       ({@link StoreRejection}), wird nur sie zurückgenommen und REJECTED.</li>
 * </ul>
 */
public final class UploadProcessor {

    private enum Mode { UPLOAD, RESTORE }

    private final RowStore rows;
    private final TombstoneStore tombstones;
    private final EventStore events;
    private final PayloadValidator payloads;
    private final UploadErrorLog errors;
    private final DeviceRegistry devices;
    private final OperationBoundary boundary;
    private final Clock clock;

    public UploadProcessor(RowStore rows, TombstoneStore tombstones, EventStore events, PayloadValidator payloads,
            UploadErrorLog errors, DeviceRegistry devices, OperationBoundary boundary, Clock clock) {
        this.rows = Objects.requireNonNull(rows, "rows");
        this.tombstones = Objects.requireNonNull(tombstones, "tombstones");
        this.events = Objects.requireNonNull(events, "events");
        this.payloads = Objects.requireNonNull(payloads, "payloads");
        this.errors = Objects.requireNonNull(errors, "errors");
        this.devices = Objects.requireNonNull(devices, "devices");
        this.boundary = Objects.requireNonNull(boundary, "boundary");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** Normale Uploads aus der Queue eines Geräts. */
    public List<UploadResult> process(UUID userId, UUID deviceId, List<UploadOperation> operations) {
        return run(userId, deviceId, operations, Mode.UPLOAD);
    }

    /**
     * Stellt gelöschte Zeilen ausdrücklich wieder her (E13). Nur PUT auf Tabellen mit einfachen
     * Feldern; der Löschvermerk wird entfernt und die Zeile mit den übergebenen Werten angelegt.
     * Kindzeilen, etwa Schritte einer Quest, stellt die App einzeln nach der Elternzeile wieder her.
     */
    public List<UploadResult> restore(UUID userId, UUID deviceId, List<UploadOperation> operations) {
        return run(userId, deviceId, operations, Mode.RESTORE);
    }

    private List<UploadResult> run(UUID userId, UUID deviceId, List<UploadOperation> operations, Mode mode) {
        Objects.requireNonNull(userId, "userId");
        Objects.requireNonNull(deviceId, "deviceId");
        if (devices.isRevoked(userId, deviceId)) {
            throw new DeviceRevokedException(deviceId);
        }
        StampClock stamps = new StampClock(clock.millis());
        return operations.stream().map(operation -> processOne(userId, operation, stamps, mode)).toList();
    }

    private UploadResult processOne(UUID userId, UploadOperation operation, StampClock stamps, Mode mode) {
        UploadResult result;
        try {
            result = boundary.run(() -> evaluate(userId, operation, stamps, mode));
        } catch (StoreRejection rejection) {
            result = UploadResult.rejected(operation.id(), rejection.reason());
        }
        if (result.status() == UploadStatus.REJECTED) {
            errors.record(userId, operation, result.reason());
        }
        return result;
    }

    private UploadResult evaluate(UUID userId, UploadOperation operation, StampClock stamps, Mode mode) {
        UUID id = operation.id();
        if (!Ids.isUuidV7(id)) {
            return UploadResult.rejected(id, "id ist keine UUIDv7");
        }
        Optional<SyncPolicy> policy = SyncTables.policyOf(operation.table());
        if (policy.isEmpty()) {
            return UploadResult.rejected(id, "Unbekannte Tabelle " + operation.table());
        }
        if (!policy.get().allows(operation.op())) {
            return UploadResult.rejected(id, notAllowedReason(policy.get(), operation));
        }
        if (mode == Mode.RESTORE && (policy.get() != SyncPolicy.FIELDS_LWW || operation.op() != OpType.PUT)) {
            return UploadResult.rejected(id, "Wiederherstellen geht nur mit PUT auf Tabellen mit einfachen Feldern");
        }
        Object owner = operation.data().get("user_id");
        if (owner != null && !sameUser(userId, owner)) {
            return UploadResult.rejected(id, "user_id gehört zu einem anderen Konto");
        }
        Optional<String> payloadProblem = checkPayload(operation);
        if (payloadProblem.isPresent()) {
            return UploadResult.rejected(id, payloadProblem.get());
        }
        return switch (policy.get()) {
            case APPEND_ONLY -> append(userId, operation);
            case FIELDS_LWW -> applyFields(userId, operation, stamps, mode);
            case SERVER_MANAGED, LOCAL_ONLY -> throw new IllegalStateException("Von allows() ausgeschlossen");
        };
    }

    /** Vergleicht als UUID, damit Groß- und Kleinschreibung keine Rolle spielt. */
    private static boolean sameUser(UUID userId, Object owner) {
        try {
            return userId.equals(UUID.fromString(owner.toString()));
        } catch (IllegalArgumentException notAUuid) {
            return false;
        }
    }

    private static String notAllowedReason(SyncPolicy policy, UploadOperation operation) {
        return switch (policy) {
            case APPEND_ONLY -> operation.table() + " wird nur angehängt; " + operation.op() + " ist nicht erlaubt";
            case SERVER_MANAGED -> operation.table() + " schreibt nur der Server";
            case LOCAL_ONLY -> operation.table() + " bleibt auf dem Gerät";
            case FIELDS_LWW -> operation.op() + " ist für " + operation.table() + " nicht erlaubt";
        };
    }

    private Optional<String> checkPayload(UploadOperation operation) {
        return switch (PayloadTarget.resolve(operation.op(), operation.table(), operation.data())) {
            case PayloadTarget.None none -> Optional.empty();
            case PayloadTarget.Invalid invalid -> Optional.of(invalid.reason());
            case PayloadTarget.Schema schema -> payloads.validate(schema.id(), operation.data().get("payload"))
                    .map(problem -> "Nutzlast passt nicht zu " + schema.id() + ": " + problem);
        };
    }

    private UploadResult append(UUID userId, UploadOperation operation) {
        UUID id = operation.id();
        String dedupKey = null;
        if (operation.table().equals("events")) {
            Map<String, Object> data = operation.data();
            if (!(data.get("type") instanceof String type) || !DedupKeys.isKnownType(type)) {
                return UploadResult.rejected(id, "Unbekannter Ereignistyp");
            }
            if (!(data.get("payload") instanceof Map<?, ?> payload)) {
                return UploadResult.rejected(id, "Ereignis ohne Nutzlast");
            }
            String expected;
            try {
                expected = DedupKeys.compute(type, payload).orElse(null);
            } catch (IllegalArgumentException missingField) {
                return UploadResult.rejected(id, missingField.getMessage());
            }
            if (!Objects.equals(expected, data.get("dedup_key"))) {
                return UploadResult.rejected(id, "dedup_key passt nicht zu Typ und Nutzlast");
            }
            dedupKey = expected;
        }
        return switch (events.append(operation.table(), id, userId, dedupKey, operation.data())) {
            case APPENDED -> UploadResult.applied(id);
            case DUPLICATE_ID -> UploadResult.duplicate(id, "Ereignis-ID bereits gespeichert");
            case DUPLICATE_KEY -> UploadResult.duplicate(id, "Fachlicher Schlüssel bereits belegt");
        };
    }

    private UploadResult applyFields(UUID userId, UploadOperation operation, StampClock stamps, Mode mode) {
        UUID id = operation.id();
        String table = operation.table();
        // Erst sperren, dann den Vermerk lesen: Wer auf eine gleichzeitige Löschung warten musste,
        // sieht danach deren Vermerk.
        Optional<RowStore.StoredRow> stored = rows.find(table, id);
        Optional<UUID> deletedBy = tombstones.ownerOf(table, id);
        if (deletedBy.filter(owner -> !owner.equals(userId)).isPresent()
                || stored.filter(row -> !row.userId().equals(userId)).isPresent()) {
            return UploadResult.rejected(id, "ID gehört zu einem anderen Konto");
        }
        if (operation.op() == OpType.DELETE) {
            if (stored.isPresent()) {
                rows.delete(table, id, userId);
            }
            return UploadResult.applied(id);
        }
        return switch (FieldWrites.of(operation, stamps)) {
            case FieldWrites.Invalid invalid -> UploadResult.rejected(id, invalid.reason());
            case FieldWrites.Valid valid -> mode == Mode.RESTORE
                    ? restoreRow(table, id, userId, valid.writes(), deletedBy.isPresent(), stored.isPresent())
                    : writeRow(operation, userId, valid.writes(), deletedBy.isPresent(), stored);
        };
    }

    private UploadResult restoreRow(String table, UUID id, UUID userId, List<FieldWrites.Write> writes,
            boolean deleted, boolean exists) {
        if (exists) {
            return UploadResult.rejected(id, "Zeile ist nicht gelöscht; ändern statt wiederherstellen");
        }
        if (deleted) {
            tombstones.remove(table, id, userId);
        }
        rows.insert(table, id, userId, fieldsOf(writes), stampsOf(writes));
        return UploadResult.applied(id);
    }

    private UploadResult writeRow(UploadOperation operation, UUID userId, List<FieldWrites.Write> writes,
            boolean deleted, Optional<RowStore.StoredRow> stored) {
        UUID id = operation.id();
        if (deleted) {
            return UploadResult.ignoredDeleted(id, "Zeile gelöscht; die Löschung gewinnt");
        }
        if (stored.isEmpty()) {
            if (operation.op() == OpType.PATCH) {
                return UploadResult.ignoredDeleted(id, "Zeile existiert nicht (mehr)");
            }
            rows.insert(operation.table(), id, userId, fieldsOf(writes), stampsOf(writes));
            return UploadResult.applied(id);
        }
        return merge(operation.table(), id, userId, stored.get(), writes);
    }

    /** Übernimmt je Stempelschlüssel nur, was neuer ist als der Stand auf dem Server. */
    private UploadResult merge(String table, UUID id, UUID userId, RowStore.StoredRow stored,
            List<FieldWrites.Write> writes) {
        Map<String, FieldStamp> versions = new TreeMap<>(stored.versions());
        Map<String, Object> fields = new LinkedHashMap<>();
        List<String> older = new ArrayList<>();
        for (FieldWrites.Write write : writes) {
            FieldStamp current = versions.get(write.stampKey());
            if (current == null || write.stamp().isNewerThan(current)) {
                fields.putAll(write.fields());
                versions.put(write.stampKey(), write.stamp());
            } else {
                older.add(write.stampKey());
            }
        }
        if (fields.isEmpty()) {
            return UploadResult.ignoredStale(id, "Jedes Feld ist auf dem Server gleich alt oder neuer");
        }
        rows.update(table, id, userId, fields, versions);
        return older.isEmpty()
                ? UploadResult.applied(id)
                : UploadResult.applied(id, "Teilweise übernommen; auf dem Server neuer: " + String.join(", ", older));
    }

    private static Map<String, Object> fieldsOf(List<FieldWrites.Write> writes) {
        Map<String, Object> fields = new LinkedHashMap<>();
        writes.forEach(write -> fields.putAll(write.fields()));
        return fields;
    }

    private static Map<String, FieldStamp> stampsOf(List<FieldWrites.Write> writes) {
        Map<String, FieldStamp> stamps = new TreeMap<>();
        writes.forEach(write -> stamps.put(write.stampKey(), write.stamp()));
        return stamps;
    }
}
