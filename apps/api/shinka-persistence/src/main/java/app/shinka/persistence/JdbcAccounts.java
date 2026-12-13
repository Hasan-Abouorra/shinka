package app.shinka.persistence;

import app.shinka.domain.account.Account;
import app.shinka.domain.account.AccountStatus;
import app.shinka.domain.account.AccountStore;
import app.shinka.domain.account.Identity;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** Konten und Identitäten in {@code users} und {@code identities} (ADR 0017). */
public final class JdbcAccounts implements AccountStore {

    /**
     * Längste Pause ohne Anweisung, solange ein Lauf ein Konto zur Löschung reserviert hat. Die Pause entsteht
     * beim Aufruf des Anmeldedienstes (höchstens etwa 15 Sekunden je Identität); hängt der Lauf länger, beendet
     * PostgreSQL die Sitzung samt Reservierung, und ein anderer Lauf übernimmt.
     */
    static final Duration CLAIM_IDLE_LIMIT = Duration.ofMinutes(2);

    private final ConnectionSource connections;
    private final Duration claimIdleLimit;

    public JdbcAccounts(ConnectionSource connections) {
        this(connections, CLAIM_IDLE_LIMIT);
    }

    /** Mit eigener Grenze für hängende Läufe, für Tests. */
    JdbcAccounts(ConnectionSource connections, Duration claimIdleLimit) {
        this.connections = Objects.requireNonNull(connections, "connections");
        this.claimIdleLimit = Objects.requireNonNull(claimIdleLimit, "claimIdleLimit");
    }

    @Override
    public Optional<Account> findByIdentity(Identity identity) {
        String sql = "SELECT u.id, u.status FROM identities i JOIN users u ON u.id = i.user_id "
                + "WHERE i.provider = ? AND i.subject = ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setString(1, identity.provider());
            statement.setString(2, identity.subject());
            return account(statement);
        } catch (SQLException error) {
            throw failure("Konto zur Anmeldung lesen", error);
        }
    }

    /**
     * Erst das Konto, dann die Identität mit {@code ON CONFLICT DO NOTHING}. Legt eine gleichzeitige
     * Anmeldung dieselbe Identität an, wartet PostgreSQL auf sie und fügt nichts ein; dann wird das
     * eigene, noch leere Konto wieder entfernt und das vorhandene geliefert.
     */
    @Override
    public Account createWithIdentity(UUID newUserId, Identity identity) {
        try {
            execute("INSERT INTO users (id) VALUES (?)", newUserId);
            int inserted = execute("INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?) "
                    + "ON CONFLICT (provider, subject) DO NOTHING", identity.provider(), identity.subject(), newUserId);
            if (inserted == 1) {
                return new Account(newUserId, AccountStatus.ACTIVE);
            }
            execute("DELETE FROM users WHERE id = ?", newUserId);
            return findByIdentity(identity)
                    .orElseThrow(() -> new PersistenceException("Identität vorhanden, Konto aber nicht", null));
        } catch (SQLException error) {
            throw failure("Konto anlegen", error);
        }
    }

    @Override
    public Optional<Account> find(UUID userId) {
        try (PreparedStatement statement = connections.current().prepareStatement("SELECT id, status FROM users WHERE id = ?")) {
            statement.setObject(1, userId);
            return account(statement);
        } catch (SQLException error) {
            throw failure("Konto lesen", error);
        }
    }

    @Override
    public Optional<Instant> requestDeletion(UUID userId, Instant now) {
        String sql = "UPDATE users SET status = 'deletion_requested', "
                + "deletion_requested_at = coalesce(deletion_requested_at, ?) WHERE id = ? RETURNING deletion_requested_at";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
            statement.setObject(2, userId);
            try (ResultSet rows = statement.executeQuery()) {
                // Keine Zeile: Eine gleichzeitige Löschung hat das Konto gerade entfernt.
                return rows.next() ? Optional.of(rows.getObject(1, OffsetDateTime.class).toInstant()) : Optional.empty();
            }
        } catch (SQLException error) {
            throw failure("Löschanfrage speichern", error);
        }
    }

    @Override
    public List<Identity> identitiesOf(UUID userId) {
        String sql = "SELECT provider, subject FROM identities WHERE user_id = ? ORDER BY provider, subject";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                List<Identity> identities = new ArrayList<>();
                while (rows.next()) {
                    identities.add(new Identity(rows.getString(1), rows.getString(2)));
                }
                return identities;
            }
        } catch (SQLException error) {
            throw failure("Identitäten lesen", error);
        }
    }

    @Override
    public List<UUID> dueForPurge(Instant requestedUntil, int limit) {
        // Noch nie gescheiterte zuerst, dann die am längsten nicht versuchten: Hängt ein Konto, kommen die übrigen dran.
        String sql = "SELECT id FROM users WHERE status = 'deletion_requested' AND deletion_requested_at <= ? "
                + "ORDER BY last_purge_failure_at NULLS FIRST, deletion_requested_at, id LIMIT ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, OffsetDateTime.ofInstant(requestedUntil, ZoneOffset.UTC));
            statement.setInt(2, limit);
            try (ResultSet rows = statement.executeQuery()) {
                List<UUID> due = new ArrayList<>();
                while (rows.next()) {
                    due.add(rows.getObject(1, UUID.class));
                }
                return due;
            }
        } catch (SQLException error) {
            throw failure("Fällige Löschungen lesen", error);
        }
    }

    @Override
    public boolean claimForPurge(UUID userId) {
        // Zeilensperre bis zum Ende der Transaktion; SKIP LOCKED wartet nicht auf einen anderen Lauf. Bricht der
        // Prozess ab, beendet PostgreSQL mit der Verbindung auch die Sperre. Hängt er nur oder ist sein Rechner
        // nicht mehr erreichbar, beendet PostgreSQL die Sitzung nach CLAIM_IDLE_LIMIT; sonst erst TCP-Keepalive.
        String claim = "SELECT 1 FROM users WHERE id = ? AND status = 'deletion_requested' FOR UPDATE SKIP LOCKED";
        String limit = "SELECT set_config('idle_in_transaction_session_timeout', ?, true)";
        try {
            Connection connection = connections.current();
            try (PreparedStatement statement = connection.prepareStatement(claim)) {
                statement.setObject(1, userId);
                try (ResultSet rows = statement.executeQuery()) {
                    if (!rows.next()) {
                        return false;
                    }
                }
            }
            try (PreparedStatement statement = connection.prepareStatement(limit)) {
                statement.setString(1, claimIdleLimit.toMillis() + "ms");
                statement.execute();
            }
            return true;
        } catch (SQLException error) {
            throw failure("Konto für die Löschung reservieren", error);
        }
    }

    /** Ein DELETE auf {@code users}; jede Tabelle mit {@code user_id} folgt per Kaskade. */
    @Override
    public boolean purge(UUID userId) {
        try {
            return execute("DELETE FROM users WHERE id = ? AND status = 'deletion_requested'", userId) == 1;
        } catch (SQLException error) {
            throw failure("Konto löschen", error);
        }
    }

    @Override
    public void recordPurgeFailure(UUID userId, Instant at) {
        try {
            execute("UPDATE users SET purge_attempts = purge_attempts + 1, last_purge_failure_at = ? WHERE id = ?",
                    OffsetDateTime.ofInstant(at, ZoneOffset.UTC), userId);
        } catch (SQLException error) {
            throw failure("Löschversuch vermerken", error);
        }
    }

    @Override
    public int countPendingDeletions(Instant requestedUntil) {
        String sql = "SELECT count(*) FROM users WHERE status = 'deletion_requested' AND deletion_requested_at <= ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, OffsetDateTime.ofInstant(requestedUntil, ZoneOffset.UTC));
            try (ResultSet rows = statement.executeQuery()) {
                rows.next();
                return rows.getInt(1);
            }
        } catch (SQLException error) {
            throw failure("Offene Löschungen zählen", error);
        }
    }

    private Optional<Account> account(PreparedStatement statement) throws SQLException {
        try (ResultSet rows = statement.executeQuery()) {
            return rows.next()
                    ? Optional.of(new Account(rows.getObject(1, UUID.class), AccountStatus.fromStored(rows.getString(2))))
                    : Optional.empty();
        }
    }

    private int execute(String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            for (int index = 0; index < parameters.length; index++) {
                statement.setObject(index + 1, parameters[index]);
            }
            return statement.executeUpdate();
        }
    }

    private static PersistenceException failure(String action, SQLException error) {
        return new PersistenceException(action + " fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
    }
}
