package app.shinka.domain.sync;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Übernimmt Operationen aus der Upload-Queue nach den Konfliktregeln je Tabelle
 * (Anforderung R1). Rein fachlich: keine Abhängigkeit auf Spring oder Datenbank.
 *
 * <ul>
 *   <li>Jede Operation bekommt ein eigenes Ergebnis; eine abgelehnte Operation
 *       hält die übrigen nicht auf und wird über {@link UploadErrorLog} festgehalten.</li>
 *   <li>Ereignisse werden nur angehängt. Eine bekannte ID oder ein belegter fachlicher
 *       Schlüssel ergibt {@link UploadStatus#DUPLICATE} und ändert nichts.</li>
 *   <li>Den fachlichen Schlüssel rechnet der Server selbst nach.</li>
 *   <li>Eine Feldänderung an einer gelöschten Zeile wird ignoriert: Die Löschung gewinnt.</li>
 * </ul>
 */
public final class UploadProcessor {

    private final RowStore rows;
    private final EventStore events;
    private final PayloadValidator payloads;
    private final UploadErrorLog errors;

    public UploadProcessor(RowStore rows, EventStore events, PayloadValidator payloads, UploadErrorLog errors) {
        this.rows = Objects.requireNonNull(rows, "rows");
        this.events = Objects.requireNonNull(events, "events");
        this.payloads = Objects.requireNonNull(payloads, "payloads");
        this.errors = Objects.requireNonNull(errors, "errors");
    }

    public List<UploadResult> process(UUID userId, List<UploadOperation> operations) {
        Objects.requireNonNull(userId, "userId");
        return operations.stream().map(operation -> processOne(userId, operation)).toList();
    }

    private UploadResult processOne(UUID userId, UploadOperation operation) {
        UploadResult result = evaluate(userId, operation);
        if (result.status() == UploadStatus.REJECTED) {
            errors.record(userId, operation, result.reason());
        }
        return result;
    }

    private UploadResult evaluate(UUID userId, UploadOperation operation) {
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
            case FIELDS_LWW -> applyFields(userId, operation);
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

    private UploadResult applyFields(UUID userId, UploadOperation operation) {
        UUID id = operation.id();
        return switch (operation.op()) {
            case PUT -> rows.upsert(operation.table(), id, userId, operation.data())
                    ? UploadResult.applied(id)
                    : UploadResult.rejected(id, "ID gehört zu einem anderen Konto");
            case PATCH -> rows.patch(operation.table(), id, userId, operation.data())
                    ? UploadResult.applied(id)
                    : UploadResult.ignoredDeleted(id);
            case DELETE -> {
                rows.delete(operation.table(), id, userId);
                yield UploadResult.applied(id);
            }
        };
    }
}
