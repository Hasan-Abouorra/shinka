package app.shinka.domain.sync;

import java.util.UUID;

/**
 * Zustand der Geräte auf dem Server (E13). Ein abgemeldetes oder ausgemustertes Gerät darf
 * nichts mehr hochladen: Seine Queue könnte Zeilen enthalten, deren Löschvermerk schon
 * entfernt ist. Es muss seine lokalen Daten löschen und sich neu anmelden.
 */
public interface DeviceRegistry {

    boolean isRevoked(UUID userId, UUID deviceId);
}
