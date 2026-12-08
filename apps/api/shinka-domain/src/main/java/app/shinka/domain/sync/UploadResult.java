package app.shinka.domain.sync;

import java.util.Objects;
import java.util.UUID;

/**
 * Ergebnis einer einzelnen Operation. {@code reason} erklärt jeden Status außer einem
 * vollständigen APPLIED; bei teilweiser Übernahme nennt es die Felder, die auf dem Server neuer waren.
 */
public record UploadResult(UUID id, UploadStatus status, String reason) {

    public UploadResult {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(status, "status");
    }

    /** Derselbe Status mit einem Zusatz zum Grund, etwa einer Korrektur des Stempels. */
    UploadResult withNote(String note) {
        return new UploadResult(id, status, reason == null ? note : reason + "; " + note);
    }

    static UploadResult applied(UUID id) {
        return new UploadResult(id, UploadStatus.APPLIED, null);
    }

    static UploadResult applied(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.APPLIED, reason);
    }

    static UploadResult duplicate(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.DUPLICATE, reason);
    }

    static UploadResult ignoredDeleted(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.IGNORED_DELETED, reason);
    }

    static UploadResult ignoredStale(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.IGNORED_STALE, reason);
    }

    static UploadResult rejected(UUID id, String reason) {
        return new UploadResult(id, UploadStatus.REJECTED, reason);
    }
}
