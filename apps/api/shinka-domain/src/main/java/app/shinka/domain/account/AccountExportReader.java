package app.shinka.domain.account;

import java.time.Instant;
import java.util.UUID;

/** Liest alle Daten eines Kontos als JSON-Dokument; jede Zeile genau einmal, in fester Reihenfolge. */
@FunctionalInterface
public interface AccountExportReader {

    String exportJson(UUID userId, Instant exportedAt);
}
