package app.shinka.domain.sync;

import java.util.Optional;
import java.util.UUID;

/**
 * Löschvermerke auf dem Server (E13, ADR 0015). Normale Uploads kommen gegen einen Vermerk
 * nicht an; nur {@link UploadProcessor#restore} entfernt ihn ausdrücklich. Wann Vermerke
 * endgültig verschwinden, regelt die Datenbank ({@code purge_tombstones}).
 */
public interface TombstoneStore {

    /** Konto, dem der Löschvermerk gehört, falls die Zeile gelöscht wurde. */
    Optional<UUID> ownerOf(String table, UUID id);

    /** Entfernt den Vermerk für eine ausdrückliche Wiederherstellung. */
    void remove(String table, UUID id, UUID userId);
}
