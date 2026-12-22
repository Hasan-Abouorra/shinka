package app.shinka.api.config;

import app.shinka.domain.account.AccountExportReader;
import app.shinka.domain.account.AccountStore;
import app.shinka.domain.account.VocabularyCsvReader;
import app.shinka.domain.sync.AccountGate;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.EventStore;
import app.shinka.domain.sync.OperationBoundary;
import app.shinka.domain.sync.RowStore;
import app.shinka.domain.sync.StampCorrections;
import app.shinka.domain.sync.TombstoneStore;
import app.shinka.domain.sync.UploadErrorLog;
import app.shinka.persistence.ConnectionSource;
import app.shinka.persistence.JdbcAccountExport;
import app.shinka.persistence.JdbcAccountGate;
import app.shinka.persistence.JdbcAccounts;
import app.shinka.persistence.JdbcDeviceRegistry;
import app.shinka.persistence.JdbcEventStore;
import app.shinka.persistence.JdbcRowStore;
import app.shinka.persistence.JdbcStampCorrections;
import app.shinka.persistence.JdbcTombstoneStore;
import app.shinka.persistence.JdbcUploadErrorLog;
import app.shinka.persistence.JdbcVocabularyCsv;
import app.shinka.persistence.SavepointBoundary;
import app.shinka.persistence.SchemaCatalog;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.util.random.RandomGenerator;
import javax.sql.DataSource;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Datenbankzugriff (ADR 0016): Die Adapter aus {@code shinka-persistence} arbeiten mit der Verbindung
 * der laufenden Spring-Transaktion. Jede Nutzung liegt in einer Transaktion, die der Aufrufer führt.
 */
@Configuration(proxyBeanMethods = false)
public class PersistenceConfig {

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    /** Zufall für UUIDv7 der Server-Zeilen; nicht vorhersagbar. */
    @Bean
    RandomGenerator random() {
        return new SecureRandom();
    }

    @Bean
    TransactionTemplate transactionTemplate(PlatformTransactionManager transactions) {
        return new TransactionTemplate(transactions);
    }

    @Bean
    ConnectionSource connectionSource(DataSource dataSource) {
        return new TransactionalConnections(dataSource);
    }

    /** Spalten und Typen aus der migrierten Datenbank; deshalb erst nach Flyway. */
    @Bean
    @DependsOnDatabaseInitialization
    SchemaCatalog schemaCatalog(DataSource dataSource) throws SQLException {
        try (Connection connection = dataSource.getConnection()) {
            return SchemaCatalog.load(connection);
        }
    }

    @Bean
    RowStore rowStore(ConnectionSource connections, SchemaCatalog catalog) {
        return new JdbcRowStore(connections, catalog);
    }

    @Bean
    TombstoneStore tombstoneStore(ConnectionSource connections) {
        return new JdbcTombstoneStore(connections);
    }

    @Bean
    EventStore eventStore(ConnectionSource connections, SchemaCatalog catalog) {
        return new JdbcEventStore(connections, catalog);
    }

    @Bean
    UploadErrorLog uploadErrorLog(ConnectionSource connections, Clock clock) {
        return new JdbcUploadErrorLog(connections, clock);
    }

    @Bean
    DeviceRegistry deviceRegistry(ConnectionSource connections) {
        return new JdbcDeviceRegistry(connections);
    }

    @Bean
    AccountGate accountGate(ConnectionSource connections) {
        return new JdbcAccountGate(connections);
    }

    @Bean
    StampCorrections stampCorrections(ConnectionSource connections) {
        return new JdbcStampCorrections(connections);
    }

    @Bean
    OperationBoundary operationBoundary(ConnectionSource connections) {
        return new SavepointBoundary(connections);
    }

    @Bean
    AccountStore accountStore(ConnectionSource connections) {
        return new JdbcAccounts(connections);
    }

    @Bean
    AccountExportReader accountExportReader(ConnectionSource connections, SchemaCatalog catalog) {
        return new JdbcAccountExport(connections, catalog);
    }

    @Bean
    VocabularyCsvReader vocabularyCsvReader(ConnectionSource connections) {
        return new JdbcVocabularyCsv(connections);
    }
}
