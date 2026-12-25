package app.shinka.domain.sync;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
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
 *   <li>Ein gesperrtes Konto oder ein abgemeldetes Gerät darf nichts schreiben. Eine Änderung, deren
 *       Stempel von einem abgemeldeten Gerät stammt, wird auch unter anderer Geräte-ID abgelehnt,
 *       sobald sie etwas ändern würde (E13-Auflage).</li>
 *   <li>Zeigt die Mission einer Quest oder die Kampagne einer Mission ins Leere, wird die Zeile ohne
 *       diesen Verweis gespeichert, wie beim Löschen des Ziels (ADR 0037, Punkt 11).</li>
 * </ul>
 */
public final class UploadProcessor {

    private enum Mode { UPLOAD, RESTORE }

    private static final String CORRECTED_NOTE = "Zeitstempel korrigiert: Geräteuhr geht mehr als 5 Minuten vor";
    private static final String DETACHED_NOTE = "ohne Verweis gespeichert, das Ziel gibt es nicht mehr: ";

    private final UploadPorts ports;
    private final Clock clock;

    public UploadProcessor(UploadPorts ports, Clock clock) {
        this.ports = Objects.requireNonNull(ports, "ports");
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
        if (!ports.accounts().isActive(userId)) {
            throw new AccountLockedException();
        }
        if (ports.devices().isRevoked(userId, deviceId)) {
            throw new DeviceRevokedException(deviceId);
        }
        Request request = new Request(userId, new StampClock(clock.millis(), userId, ports.corrections()));
        return operations.stream().map(operation -> processOne(request, operation, mode)).toList();
    }

    /** Was für eine Anfrage gilt: Konto, Zeitkorrektur und welche Geräte schon geprüft sind. */
    private final class Request {

        private final UUID userId;
        private final StampClock stamps;
        private final Map<String, Boolean> revokedDevices = new HashMap<>();

        private Request(UUID userId, StampClock stamps) {
            this.userId = userId;
            this.stamps = stamps;
        }

        private boolean revoked(String deviceId) {
            return revokedDevices.computeIfAbsent(deviceId,
                    id -> ports.devices().isRevoked(userId, UUID.fromString(id)));
        }
    }

    private UploadResult processOne(Request request, UploadOperation operation, Mode mode) {
        UploadResult result;
        try {
            result = ports.boundary().run(() -> evaluate(request, operation, mode));
        } catch (StoreRejection rejection) {
            result = UploadResult.rejected(operation.id(), rejection.reason());
        }
        if (result.status() == UploadStatus.REJECTED) {
            ports.errors().record(request.userId, operation, result.reason());
        }
        return result;
    }

    private UploadResult evaluate(Request request, UploadOperation operation, Mode mode) {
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
        if (owner != null && !sameUser(request.userId, owner)) {
            return UploadResult.rejected(id, "user_id gehört zu einem anderen Konto");
        }
        Optional<String> payloadProblem = checkPayload(operation);
        if (payloadProblem.isPresent()) {
            return UploadResult.rejected(id, payloadProblem.get());
        }
        return switch (policy.get()) {
            case APPEND_ONLY -> append(request.userId, operation);
            case FIELDS_LWW -> applyFields(request, operation, mode);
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
            case PayloadTarget.Schema schema -> ports.payloads().validate(schema.id(), operation.data().get("payload"))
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
        return switch (ports.events().append(operation.table(), id, userId, dedupKey, operation.data())) {
            case APPENDED -> UploadResult.applied(id);
            case DUPLICATE_ID -> UploadResult.duplicate(id, "Ereignis-ID bereits gespeichert");
            case DUPLICATE_KEY -> UploadResult.duplicate(id, "Fachlicher Schlüssel bereits belegt");
        };
    }

    private UploadResult applyFields(Request request, UploadOperation operation, Mode mode) {
        UUID id = operation.id();
        String table = operation.table();
        // Erst sperren, dann den Vermerk lesen: Wer auf eine gleichzeitige Löschung warten musste,
        // sieht danach deren Vermerk.
        Optional<RowStore.StoredRow> stored = ports.rows().find(table, id);
        Optional<UUID> deletedBy = ports.tombstones().ownerOf(table, id);
        if (deletedBy.filter(owner -> !owner.equals(request.userId)).isPresent()
                || stored.filter(row -> !row.userId().equals(request.userId)).isPresent()) {
            return UploadResult.rejected(id, "ID gehört zu einem anderen Konto");
        }
        if (operation.op() == OpType.DELETE) {
            if (stored.isPresent()) {
                ports.rows().delete(table, id, request.userId);
            }
            return UploadResult.applied(id);
        }
        return switch (FieldWrites.of(operation, request.stamps)) {
            case FieldWrites.Invalid invalid -> UploadResult.rejected(id, invalid.reason());
            case FieldWrites.Valid valid -> {
                Detached detached = detachMissing(request.userId, table, valid.writes());
                UploadResult result = withCorrectionNote(detached.writes(), mode == Mode.RESTORE
                        ? restoreRow(request, operation, detached.writes(), deletedBy.isPresent(), stored.isPresent())
                        : writeRow(request, operation, detached.writes(), deletedBy.isPresent(), stored));
                yield withDetachedNote(detached.columns(), result);
            }
        };
    }

    /** Schreibvorgänge nach {@link #detachMissing} und die Spalten, die dabei leer wurden. */
    private record Detached(List<FieldWrites.Write> writes, List<String> columns) {
    }

    /**
     * Leert Verweise, deren Ziel es für das Konto nicht (mehr) gibt (ADR 0037, Punkt 11). Nur die Verweise aus
     * {@link SyncTables#detachableReferencesOf}; ein Wert, der keine UUID ist, bleibt und scheitert an der Datenbank.
     */
    private Detached detachMissing(UUID userId, String table, List<FieldWrites.Write> writes) {
        Map<String, String> references = SyncTables.detachableReferencesOf(table);
        if (references.isEmpty()) {
            return new Detached(writes, List.of());
        }
        List<FieldWrites.Write> result = new ArrayList<>(writes.size());
        List<String> detached = new ArrayList<>();
        for (FieldWrites.Write write : writes) {
            Map<String, Object> fields = null;
            for (Map.Entry<String, String> reference : references.entrySet()) {
                String column = reference.getKey();
                Object value = write.fields().get(column);
                Optional<UUID> target = value == null ? Optional.empty() : uuidOf(value);
                if (target.isPresent() && !ports.rows().exists(reference.getValue(), target.get(), userId)) {
                    if (fields == null) {
                        fields = new LinkedHashMap<>(write.fields());
                    }
                    fields.put(column, null);
                    detached.add(column);
                }
            }
            result.add(fields == null ? write
                    : new FieldWrites.Write(write.stampKey(), Collections.unmodifiableMap(fields), write.stamp(),
                            write.corrected()));
        }
        return new Detached(List.copyOf(result), List.copyOf(detached));
    }

    private static Optional<UUID> uuidOf(Object value) {
        try {
            return Optional.of(UUID.fromString(value.toString()));
        } catch (IllegalArgumentException notAUuid) {
            return Optional.empty();
        }
    }

    private static UploadResult withDetachedNote(List<String> columns, UploadResult result) {
        boolean kept = result.status() == UploadStatus.APPLIED || result.status() == UploadStatus.IGNORED_STALE;
        return columns.isEmpty() || !kept ? result : result.withNote(DETACHED_NOTE + String.join(", ", columns));
    }

    private UploadResult restoreRow(Request request, UploadOperation operation, List<FieldWrites.Write> writes,
            boolean deleted, boolean exists) {
        UUID id = operation.id();
        if (exists) {
            return UploadResult.rejected(id, "Zeile ist nicht gelöscht; ändern statt wiederherstellen");
        }
        Optional<String> revoked = revokedOrigin(request, writes);
        if (revoked.isPresent()) {
            return UploadResult.rejected(id, revoked.get());
        }
        if (deleted) {
            ports.tombstones().remove(operation.table(), id, request.userId);
        }
        ports.rows().insert(operation.table(), id, request.userId, fieldsOf(writes), stampsOf(writes));
        return UploadResult.applied(id);
    }

    private UploadResult writeRow(Request request, UploadOperation operation, List<FieldWrites.Write> writes,
            boolean deleted, Optional<RowStore.StoredRow> stored) {
        UUID id = operation.id();
        if (deleted) {
            return UploadResult.ignoredDeleted(id, "Zeile gelöscht; die Löschung gewinnt");
        }
        if (stored.isEmpty()) {
            if (operation.op() == OpType.PATCH) {
                return UploadResult.ignoredDeleted(id, "Zeile existiert nicht (mehr)");
            }
            Optional<String> revoked = revokedOrigin(request, writes);
            if (revoked.isPresent()) {
                return UploadResult.rejected(id, revoked.get());
            }
            ports.rows().insert(operation.table(), id, request.userId, fieldsOf(writes), stampsOf(writes));
            return UploadResult.applied(id);
        }
        return merge(request, operation, stored.get(), writes);
    }

    /** Übernimmt je Stempelschlüssel nur, was neuer ist als der Stand auf dem Server. */
    private UploadResult merge(Request request, UploadOperation operation, RowStore.StoredRow stored,
            List<FieldWrites.Write> writes) {
        UUID id = operation.id();
        Map<String, FieldStamp> versions = new TreeMap<>(stored.versions());
        List<FieldWrites.Write> accepted = new ArrayList<>();
        List<String> older = new ArrayList<>();
        for (FieldWrites.Write write : writes) {
            FieldStamp current = versions.get(write.stampKey());
            if (current == null || write.stamp().isNewerThan(current)) {
                accepted.add(write);
            } else {
                older.add(write.stampKey());
            }
        }
        if (accepted.isEmpty()) {
            return UploadResult.ignoredStale(id, "Jedes Feld ist auf dem Server gleich alt oder neuer");
        }
        Optional<String> revoked = revokedOrigin(request, accepted);
        if (revoked.isPresent()) {
            return UploadResult.rejected(id, revoked.get());
        }
        accepted.forEach(write -> versions.put(write.stampKey(), write.stamp()));
        ports.rows().update(operation.table(), id, request.userId, fieldsOf(accepted), versions);
        return older.isEmpty()
                ? UploadResult.applied(id)
                : UploadResult.applied(id, "Teilweise übernommen; auf dem Server neuer: " + String.join(", ", older));
    }

    /**
     * Änderungen einer früheren Gerätegeneration (E13-Auflage): Stammt ein Stempel, der etwas ändern
     * würde, von einem abgemeldeten Gerät, wird die Operation abgelehnt, auch unter neuer Geräte-ID.
     */
    private static Optional<String> revokedOrigin(Request request, List<FieldWrites.Write> writes) {
        return writes.stream()
                .map(write -> write.stamp().deviceId())
                .distinct()
                .filter(request::revoked)
                .findFirst()
                .map(device -> "Änderung stammt von einem abgemeldeten Gerät; nach dem Neuabgleich bitte neu erfassen");
    }

    private static UploadResult withCorrectionNote(List<FieldWrites.Write> writes, UploadResult result) {
        boolean corrected = writes.stream().anyMatch(FieldWrites.Write::corrected);
        boolean kept = result.status() == UploadStatus.APPLIED || result.status() == UploadStatus.IGNORED_STALE;
        return corrected && kept ? result.withNote(CORRECTED_NOTE) : result;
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
