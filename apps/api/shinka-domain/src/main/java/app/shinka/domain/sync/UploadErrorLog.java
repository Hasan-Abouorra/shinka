package app.shinka.domain.sync;

import java.util.UUID;

/** Port, der abgelehnte Operationen festhält, damit die App sie anzeigen kann. */
public interface UploadErrorLog {

    void record(UUID userId, UploadOperation operation, String reason);
}
