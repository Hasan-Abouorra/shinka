package app.shinka.api.config;

import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.PrintWriter;
import java.sql.Connection;
import java.util.logging.Logger;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

/** Ohne Transaktion gibt es keine Verbindung: Eine geliehene Verbindung bliebe sonst offen. */
class TransactionalConnectionsTest {

    @Test
    void verweigertDieVerbindungAusserhalbEinerTransaktion() {
        TransactionalConnections connections = new TransactionalConnections(new UnusableDataSource());
        assertThrows(IllegalStateException.class, connections::current);
    }

    /** Darf nie gefragt werden. */
    private static final class UnusableDataSource implements DataSource {

        @Override
        public Connection getConnection() {
            throw new AssertionError("Ohne Transaktion darf keine Verbindung geholt werden");
        }

        @Override
        public Connection getConnection(String username, String password) {
            throw new AssertionError("Ohne Transaktion darf keine Verbindung geholt werden");
        }

        @Override
        public PrintWriter getLogWriter() {
            return null;
        }

        @Override
        public void setLogWriter(PrintWriter out) {
        }

        @Override
        public void setLoginTimeout(int seconds) {
        }

        @Override
        public int getLoginTimeout() {
            return 0;
        }

        @Override
        public Logger getParentLogger() {
            return Logger.getGlobal();
        }

        @Override
        public <T> T unwrap(Class<T> type) {
            throw new UnsupportedOperationException();
        }

        @Override
        public boolean isWrapperFor(Class<?> type) {
            return false;
        }
    }
}
