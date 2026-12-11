package app.shinka.domain.sync;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Zustand der Geräte auf dem Server (E13). Ein abgemeldetes oder ausgemustertes Gerät darf
 * nichts mehr hochladen: Seine Queue könnte Zeilen enthalten, deren Löschvermerk schon
 * entfernt ist. Es muss seine lokalen Daten löschen und sich neu anmelden.
 */
public interface DeviceRegistry {

    /**
     * Ob das Gerät abgemeldet ist. Ein Gerät ohne Kontakt seit {@link Devices#EXPIRE_AFTER} gilt als
     * abgelaufen und wird dabei ausgemustert; die Regel hängt nicht am Lauf einer Wartungsaufgabe.
     * Ein unbekanntes Gerät ist nicht abgemeldet.
     */
    boolean isRevoked(UUID userId, UUID deviceId);

    /**
     * Meldet einen Kontakt des Geräts mit Serverzeit; legt es beim ersten Mal an. Ist die Upload-Queue
     * leer, gilt sie ab jetzt als übertragen. Liefert {@code false} für ein abgemeldetes oder
     * abgelaufenes Gerät und ändert dann nichts.
     */
    boolean touch(UUID userId, UUID deviceId, int pendingUploads);

    /** Alle Geräte des Kontos, auch abgemeldete; nie Geräte anderer Konten. */
    List<DeviceRecord> list(UUID userId);

    /** Meldet ein eigenes Gerät ab. Liefert {@code false}, wenn das Konto kein solches Gerät hat. */
    boolean revoke(UUID userId, UUID deviceId, RevokeReason reason);

    /** Meldet alle Geräte des Kontos ab, etwa nach der Löschanfrage. */
    void revokeAll(UUID userId, RevokeReason reason);

    enum RevokeReason { SIGNED_OUT, REMOVED, INACTIVE, ACCOUNT_DELETED }

    record DeviceRecord(UUID deviceId, Instant firstSeenAt, Instant lastSeenAt, Instant expiryWarnedAt,
            Instant revokedAt, RevokeReason revokeReason) {
    }
}
