package app.shinka.persistence;

import app.shinka.domain.sync.DeviceRegistry;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.UUID;

/** Gerätezustand aus {@code device_sync_states} (E13). Ein unbekanntes Gerät gilt als aktiv. */
public final class JdbcDeviceRegistry implements DeviceRegistry {

    private final ConnectionSource connections;

    public JdbcDeviceRegistry(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    @Override
    public boolean isRevoked(UUID userId, UUID deviceId) {
        String sql = "SELECT revoked_at IS NOT NULL FROM device_sync_states WHERE user_id = ? AND device_id = ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, userId);
            statement.setObject(2, deviceId);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() && rows.getBoolean(1);
            }
        } catch (SQLException error) {
            throw new PersistenceException("Gerätezustand lesen fehlgeschlagen (SQLState " + error.getSQLState() + ")",
                    error);
        }
    }
}
