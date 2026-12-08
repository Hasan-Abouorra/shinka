package app.shinka.domain.sync;

import java.util.Map;
import java.util.UUID;

/** Port für Tabellen, in die nur angehängt wird. Implementierungen müssen idempotent sein. */
public interface EventStore {

    enum AppendResult {
        APPENDED,
        /** Die Ereignis-ID war schon gespeichert. */
        DUPLICATE_ID,
        /** Der fachliche Schlüssel war für diesen Nutzer schon belegt. */
        DUPLICATE_KEY
    }

    AppendResult append(String table, UUID id, UUID userId, String dedupKey, Map<String, Object> data);
}
