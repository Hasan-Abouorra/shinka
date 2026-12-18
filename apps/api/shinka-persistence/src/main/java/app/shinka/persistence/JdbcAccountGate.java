package app.shinka.persistence;

import app.shinka.domain.sync.AccountGate;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.UUID;

/** Ein Konto darf synchronisieren, solange es aktiv ist; ein unbekanntes Konto nie. */
public final class JdbcAccountGate implements AccountGate {

    private final ConnectionSource connections;

    public JdbcAccountGate(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    @Override
    public boolean isActive(UUID userId) {
        try (PreparedStatement statement = connections.current()
                .prepareStatement("SELECT status = 'active' FROM users WHERE id = ?")) {
            statement.setObject(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() && rows.getBoolean(1);
            }
        } catch (SQLException error) {
            throw new PersistenceException("Kontostatus lesen fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
        }
    }
}
