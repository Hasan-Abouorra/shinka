package app.shinka.domain.sync;

import java.util.Objects;
import java.util.UUID;

/** Ergebnis einer einzelnen Operation; {@code reason} erklärt alles außer APPLIED. */
public record UploadResult(UUID id, UploadStatus status, String reason) {

    public UploadResult {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(status, "status");
    }

    static UploadResult applied(UUID id) {
        return new UploadResult(id, UploadStatus.APPLIED, null);
    }

    static UploadResult duplicate(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.DUPLICATE, reason);
    }

    static UploadResult ignoredDeleted(UUID id) {
        return new UploadResult(id, UploadStatus.IGNORED_DELETED, "Zeile gelöscht; die Löschung gewinnt");
    }

    static UploadResult rejected(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.REJECTED, reason);
    }
}
