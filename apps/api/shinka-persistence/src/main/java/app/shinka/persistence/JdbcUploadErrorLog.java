package app.shinka.persistence;

import app.shinka.domain.sync.Ids;
import app.shinka.domain.sync.StoreRejection;
import app.shinka.domain.sync.UploadErrorLog;
import app.shinka.domain.sync.UploadOperation;
import java.security.SecureRandom;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Clock;
import java.util.Objects;
import java.util.UUID;

/**
 * Hält abgelehnte Operationen in {@code upload_errors} fest, damit die App sie zeigen und der Nutzer
 * seine Eingabe retten kann. Die Daten bleiben im eigenen Konto; Export und Kontolöschung erfassen sie.
 */
public final class JdbcUploadErrorLog implements UploadErrorLog {

    private static final int MAX_TABLE_NAME = 100;

    private final ConnectionSource connections;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public JdbcUploadErrorLog(ConnectionSource connections, Clock clock) {
        this.connections = Objects.requireNonNull(connections, "connections");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    @Override
    public void record(UUID userId, UploadOperation operation, String reason) {
        String sql = "INSERT INTO upload_errors (id, user_id, op_type, table_name, row_id, reason, data) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?::jsonb)";
        String table = operation.table().length() > MAX_TABLE_NAME
                ? operation.table().substring(0, MAX_TABLE_NAME)
                : operation.table();
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, Ids.newUuidV7(clock.millis(), random));
            statement.setObject(2, userId);
            statement.setString(3, operation.op().name());
            statement.setString(4, table);
            statement.setObject(5, operation.id());
            statement.setString(6, reason);
            statement.setString(7, dataJson(operation));
            statement.executeUpdate();
        } catch (SQLException error) {
            // Scheitert schon das Festhalten, stimmt etwas Grundsätzliches nicht: Die Anfrage bricht ab.
            throw new PersistenceException("Abgelehnte Operation festhalten fehlgeschlagen (SQLState "
                    + error.getSQLState() + ")", error);
        }
    }

    private static String dataJson(UploadOperation operation) {
        try {
            return Json.write(operation.data());
        } catch (StoreRejection notJson) {
            return null;
        }
    }
}
