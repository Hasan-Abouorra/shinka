package app.shinka.persistence;

import app.shinka.domain.sync.OperationBoundary;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.util.Objects;
import java.util.function.Supplier;

/**
 * Ein Sicherungspunkt je Operation. Scheitert eine Operation, rollt PostgreSQL nur sie zurück;
 * ohne Sicherungspunkt wäre nach dem ersten Fehler die ganze Transaktion unbrauchbar.
 */
public final class SavepointBoundary implements OperationBoundary {

    private final ConnectionSource connections;

    public SavepointBoundary(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    @Override
    public <T> T run(Supplier<T> work) {
        Connection connection;
        Savepoint savepoint;
        try {
            connection = connections.current();
            savepoint = connection.setSavepoint();
        } catch (SQLException error) {
            throw new PersistenceException("Sicherungspunkt setzen fehlgeschlagen", error);
        }
        T result;
        try {
            result = work.get();
        } catch (RuntimeException failure) {
            try {
                connection.rollback(savepoint);
            } catch (SQLException rollbackError) {
                failure.addSuppressed(rollbackError);
            }
            throw failure;
        }
        try {
            connection.releaseSavepoint(savepoint);
        } catch (SQLException error) {
            throw new PersistenceException("Sicherungspunkt freigeben fehlgeschlagen", error);
        }
        return result;
    }
}
