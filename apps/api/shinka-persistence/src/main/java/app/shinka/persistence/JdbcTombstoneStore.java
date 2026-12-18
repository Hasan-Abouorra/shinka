package app.shinka.persistence;

import app.shinka.domain.sync.TombstoneStore;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** Löschvermerke in PostgreSQL (E13). Geschrieben werden sie vom Trigger, nicht von hier. */
public final class JdbcTombstoneStore implements TombstoneStore {

    private final ConnectionSource connections;

    public JdbcTombstoneStore(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    @Override
    public Optional<UUID> ownerOf(String table, UUID id) {
        String sql = "SELECT user_id FROM tombstones WHERE table_name = ? AND row_id = ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setString(1, table);
            statement.setObject(2, id);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() ? Optional.of(rows.getObject(1, UUID.class)) : Optional.empty();
            }
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Löschvermerk lesen");
        }
    }

    @Override
    public void remove(String table, UUID id, UUID userId) {
        String sql = "DELETE FROM tombstones WHERE table_name = ? AND row_id = ? AND user_id = ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setString(1, table);
            statement.setObject(2, id);
            statement.setObject(3, userId);
            statement.executeUpdate();
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Löschvermerk entfernen");
        }
    }
}
