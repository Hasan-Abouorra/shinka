package app.shinka.api.sync;

import app.shinka.api.account.CurrentAccount;
import app.shinka.api.web.InvalidRequestException;
import app.shinka.domain.sync.OpType;
import app.shinka.domain.sync.SyncTokens;
import app.shinka.domain.sync.UploadOperation;
import app.shinka.domain.sync.UploadProcessor;
import app.shinka.domain.sync.UploadResult;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Schreibweg der Geräte (ADR 0001): Upload, ausdrückliches Wiederherstellen und Sync-Token. Verstößt
 * eine Anfrage gegen den Vertrag, kommt 400; fachliche Ablehnungen einzelner Operationen stehen in
 * deren Ergebnis, damit die Upload-Queue nicht hängen bleibt.
 */
@RestController
@RequestMapping("/v1/sync")
public class SyncController {

    /** Obergrenze je Anfrage aus dem OpenAPI-Vertrag; die App teilt größere Mengen auf. */
    static final int MAX_OPERATIONS = 500;
    private static final Pattern TABLE = Pattern.compile("[a-z][a-z_]{1,62}");

    private final CurrentAccount current;
    private final UploadProcessor processor;
    private final SyncTokens tokens;

    public SyncController(CurrentAccount current, UploadProcessor processor, SyncTokens tokens) {
        this.current = Objects.requireNonNull(current, "current");
        this.processor = Objects.requireNonNull(processor, "processor");
        this.tokens = Objects.requireNonNull(tokens, "tokens");
    }

    @PostMapping("/upload")
    public UploadResponse upload(@AuthenticationPrincipal Jwt jwt, @RequestBody UploadRequest request) {
        UUID deviceId = deviceId(request.deviceId());
        List<UploadOperation> operations = operations(request.operations());
        return UploadResponse.of(current.asActive(jwt, userId -> processor.process(userId, deviceId, operations)));
    }

    @PostMapping("/restore")
    public UploadResponse restore(@AuthenticationPrincipal Jwt jwt, @RequestBody UploadRequest request) {
        UUID deviceId = deviceId(request.deviceId());
        List<UploadOperation> operations = operations(request.operations());
        return UploadResponse.of(current.asActive(jwt, userId -> processor.restore(userId, deviceId, operations)));
    }

    @PostMapping("/token")
    public TokenResponse token(@AuthenticationPrincipal Jwt jwt, @RequestBody TokenRequest request) {
        UUID deviceId = deviceId(request.deviceId());
        if (request.pendingUploads() == null || request.pendingUploads() < 0) {
            throw new InvalidRequestException("pendingUploads fehlt oder ist negativ");
        }
        int pending = request.pendingUploads();
        SyncTokens.SyncToken token = current.asActive(jwt, userId -> tokens.issue(userId, deviceId, pending));
        return new TokenResponse(token.token(), token.expiresAt().toString(), token.serverTime().toString());
    }

    private static UUID deviceId(UUID deviceId) {
        if (deviceId == null) {
            throw new InvalidRequestException("deviceId fehlt");
        }
        return deviceId;
    }

    private static List<UploadOperation> operations(List<Operation> requested) {
        if (requested == null || requested.isEmpty() || requested.size() > MAX_OPERATIONS) {
            throw new InvalidRequestException("operations braucht 1 bis " + MAX_OPERATIONS + " Operationen");
        }
        List<UploadOperation> operations = new ArrayList<>(requested.size());
        for (Operation operation : requested) {
            if (operation == null || operation.id() == null) {
                throw new InvalidRequestException("Jede Operation braucht eine id");
            }
            if (operation.table() == null || !TABLE.matcher(operation.table()).matches()) {
                throw new InvalidRequestException("Ungültiger Tabellenname");
            }
            operations.add(new UploadOperation(opType(operation.op()), operation.table(), operation.id(), operation.data()));
        }
        return operations;
    }

    private static OpType opType(String op) {
        for (OpType type : OpType.values()) {
            if (type.name().equals(op)) {
                return type;
            }
        }
        throw new InvalidRequestException("op muss PUT, PATCH oder DELETE sein");
    }

    public record UploadRequest(UUID deviceId, List<Operation> operations) {
    }

    public record Operation(String op, String table, UUID id, Map<String, Object> data) {
    }

    public record UploadResponse(List<Result> results) {

        static UploadResponse of(List<UploadResult> results) {
            return new UploadResponse(results.stream()
                    .map(result -> new Result(result.id().toString(), result.status().name(), result.reason()))
                    .toList());
        }
    }

    /** Ergebnis einer Operation; {@code reason} fehlt bei einer vollständigen Übernahme. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Result(String id, String status, String reason) {
    }

    public record TokenRequest(UUID deviceId, Integer pendingUploads) {
    }

    public record TokenResponse(String token, String expiresAt, String serverTime) {
    }
}
