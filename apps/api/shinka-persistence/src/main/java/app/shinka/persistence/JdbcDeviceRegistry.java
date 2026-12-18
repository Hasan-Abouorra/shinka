package app.shinka.persistence;

import app.shinka.domain.sync.DeviceRegistry;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

/**
 * Gerätezustand aus {@code device_sync_states} (E13). Jede Anweisung filtert nach dem Konto:
 * Ein Konto kann Geräte eines anderen weder sehen noch abmelden.
 */
public final class JdbcDeviceRegistry implements DeviceRegistry {

    private final ConnectionSource connections;

    public JdbcDeviceRegistry(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    @Override
    public boolean isRevoked(UUID userId, UUID deviceId) {
        // Mustert ein Gerät ohne Kontakt seit 180 Tagen dabei aus (E13-Auflage, device_is_revoked in V1).
        try (PreparedStatement statement = connections.current().prepareStatement("SELECT device_is_revoked(?, ?)")) {
            statement.setObject(1, userId);
            statement.setObject(2, deviceId);
            try (ResultSet rows = statement.executeQuery()) {
                rows.next();
                return rows.getBoolean(1);
            }
        } catch (SQLException error) {
            throw failure("Gerätezustand lesen", error);
        }
    }

    @Override
    public boolean touch(UUID userId, UUID deviceId, int pendingUploads) {
        try (PreparedStatement statement = connections.current().prepareStatement("SELECT touch_device(?, ?, ?)")) {
            statement.setObject(1, userId);
            statement.setObject(2, deviceId);
            statement.setInt(3, pendingUploads);
            try (ResultSet rows = statement.executeQuery()) {
                rows.next();
                return rows.getBoolean(1);
            }
        } catch (SQLException error) {
            throw failure("Gerät melden", error);
        }
    }

    @Override
    public List<DeviceRecord> list(UUID userId) {
        String sql = "SELECT device_id, first_seen_at, last_seen_at, expiry_warned_at, revoked_at, revoke_reason "
                + "FROM device_sync_states WHERE user_id = ? ORDER BY last_seen_at DESC, device_id";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                List<DeviceRecord> devices = new ArrayList<>();
                while (rows.next()) {
                    String reason = rows.getString(6);
                    devices.add(new DeviceRecord(rows.getObject(1, UUID.class), instant(rows, 2), instant(rows, 3),
                            instant(rows, 4), instant(rows, 5),
                            reason == null ? null : RevokeReason.valueOf(reason.toUpperCase(Locale.ROOT))));
                }
                return devices;
            }
        } catch (SQLException error) {
            throw failure("Geräte lesen", error);
        }
    }

    @Override
    public boolean revoke(UUID userId, UUID deviceId, RevokeReason reason) {
        String sql = "UPDATE device_sync_states SET revoked_at = coalesce(revoked_at, now()), "
                + "revoke_reason = coalesce(revoke_reason, ?) WHERE user_id = ? AND device_id = ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setString(1, reason.name().toLowerCase(Locale.ROOT));
            statement.setObject(2, userId);
            statement.setObject(3, deviceId);
            return statement.executeUpdate() == 1;
        } catch (SQLException error) {
            throw failure("Gerät abmelden", error);
        }
    }

    @Override
    public void revokeAll(UUID userId, RevokeReason reason) {
        String sql = "UPDATE device_sync_states SET revoked_at = now(), revoke_reason = ? "
                + "WHERE user_id = ? AND revoked_at IS NULL";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setString(1, reason.name().toLowerCase(Locale.ROOT));
            statement.setObject(2, userId);
            statement.executeUpdate();
        } catch (SQLException error) {
            throw failure("Geräte abmelden", error);
        }
    }

    private static Instant instant(ResultSet rows, int column) throws SQLException {
        OffsetDateTime value = rows.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    private static PersistenceException failure(String action, SQLException error) {
        return new PersistenceException(action + " fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
    }
}
