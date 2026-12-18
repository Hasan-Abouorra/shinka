package app.shinka.api.config;

import app.shinka.persistence.ConnectionSource;
import java.sql.Connection;
import java.util.Objects;
import javax.sql.DataSource;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Verbindung der laufenden Spring-Transaktion für die JDBC-Adapter (ADR 0016). Ohne Transaktion gibt
 * es keine: Die Adapter schließen Verbindungen nie selbst, eine geliehene Verbindung bliebe sonst offen.
 */
final class TransactionalConnections implements ConnectionSource {

    private final DataSource dataSource;

    TransactionalConnections(DataSource dataSource) {
        this.dataSource = Objects.requireNonNull(dataSource, "dataSource");
    }

    @Override
    public Connection current() {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Datenbankzugriff nur innerhalb einer Transaktion");
        }
        return DataSourceUtils.getConnection(dataSource);
    }
}
