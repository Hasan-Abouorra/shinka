package app.shinka.domain.sync;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Geräteverwaltung (E13 mit Auflagen, ADR 0015). Jedes Konto sieht und verwaltet nur seine Geräte.
 * Nach 150 Tagen ohne Kontakt zeigt ein Gerät seinen Ablauf an, nach 180 Tagen ist es abgemeldet.
 */
public final class Devices {

    public static final Duration WARN_AFTER = Duration.ofDays(150);
    public static final Duration EXPIRE_AFTER = Duration.ofDays(180);

    private final DeviceRegistry registry;

    public Devices(DeviceRegistry registry) {
        this.registry = Objects.requireNonNull(registry, "registry");
    }

    public enum State { ACTIVE, EXPIRING, REVOKED }

    /** Was die Geräteverwaltung zeigt; {@code expiresAt} nur für aktive Geräte. */
    public record DeviceStatus(UUID deviceId, State state, Instant lastSeenAt, Instant expiresAt,
            DeviceRegistry.RevokeReason revokeReason) {
    }

    /** Neueste zuerst. */
    public List<DeviceStatus> list(UUID userId) {
        return registry.list(userId).stream()
                .map(Devices::status)
                .sorted(Comparator.comparing(DeviceStatus::lastSeenAt).reversed())
                .toList();
    }

    /** Ein anderes eigenes Gerät entfernen, etwa ein verlorenes Telefon. */
    public boolean remove(UUID userId, UUID deviceId) {
        return registry.revoke(userId, deviceId, DeviceRegistry.RevokeReason.REMOVED);
    }

    /** Das eigene Gerät meldet sich ab, bevor es seine Daten löscht (ADR 0012). */
    public boolean signOut(UUID userId, UUID deviceId) {
        return registry.revoke(userId, deviceId, DeviceRegistry.RevokeReason.SIGNED_OUT);
    }

    static DeviceStatus status(DeviceRegistry.DeviceRecord device) {
        if (device.revokedAt() != null) {
            return new DeviceStatus(device.deviceId(), State.REVOKED, device.lastSeenAt(), null, device.revokeReason());
        }
        State state = device.expiryWarnedAt() != null ? State.EXPIRING : State.ACTIVE;
        return new DeviceStatus(device.deviceId(), state, device.lastSeenAt(), device.lastSeenAt().plus(EXPIRE_AFTER), null);
    }
}
