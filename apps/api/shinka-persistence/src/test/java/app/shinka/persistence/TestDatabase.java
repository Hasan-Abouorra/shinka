package app.shinka.persistence;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Eigenes Schema je Testklasse mit den echten Migrationen aus {@code db/migrations}.
 * Ohne Datenbank (weder {@code shinka.test.jdbcUrl} noch {@code SHINKA_TEST_JDBC_URL}) gibt es keins,
 * und die Tests werden übersprungen, außer in der CI: Dort schlagen sie fehl.
 */
final class TestDatabase {

    private final String url;
    private final Properties credentials;
    private final String schema = "it_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

    private TestDatabase(String url, Properties credentials) {
        this.url = url;
        this.credentials = credentials;
    }

    static Optional<TestDatabase> fromEnvironment() {
        String url = setting("shinka.test.jdbcUrl", "SHINKA_TEST_JDBC_URL");
        if (url == null || url.isBlank()) {
            // In der CI (GitHub setzt CI=true) ist eine fehlende Datenbank ein Fehler, kein stilles Überspringen.
            if ("true".equalsIgnoreCase(System.getenv("CI"))) {
                throw new IllegalStateException("In der CI muss SHINKA_TEST_JDBC_URL gesetzt sein");
            }
            return Optional.empty();
        }
        Properties credentials = new Properties();
        credentials.setProperty("user", Optional.ofNullable(setting("shinka.test.dbUser", "SHINKA_TEST_DB_USER")).orElse("shinka"));
        credentials.setProperty("password",
                Optional.ofNullable(setting("shinka.test.dbPassword", "SHINKA_TEST_DB_PASSWORD")).orElse("shinka-local"));
        // Meldungen der Datenbank ohne Detail: Es kann die ganze Zeile samt Inhalten enthalten (E10).
        credentials.setProperty("logServerErrorDetail", "false");
        return Optional.of(new TestDatabase(url, credentials));
    }

    private static String setting(String property, String variable) {
        return Optional.ofNullable(System.getProperty(property)).orElse(System.getenv(variable));
    }

    void create() throws SQLException {
        try (Connection connection = DriverManager.getConnection(url, credentials);
                Statement statement = connection.createStatement()) {
            statement.execute("CREATE SCHEMA " + schema);
            statement.execute("SET search_path TO " + schema);
            for (Path migration : migrations()) {
                statement.execute(Files.readString(migration, StandardCharsets.UTF_8));
            }
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    /** Verbindung im Testschema, ohne Autocommit: Jeder Test rollt am Ende zurück. */
    Connection connect() throws SQLException {
        Connection connection = DriverManager.getConnection(url, credentials);
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET search_path TO " + schema);
        }
        connection.setAutoCommit(false);
        return connection;
    }

    void drop() throws SQLException {
        try (Connection connection = DriverManager.getConnection(url, credentials);
                Statement statement = connection.createStatement()) {
            statement.execute("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
        }
    }

    private static List<Path> migrations() throws IOException {
        Path directory = Path.of(Optional.ofNullable(System.getProperty("shinka.migrations.dir"))
                .orElse("../../../db/migrations"));
        try (Stream<Path> files = Files.list(directory)) {
            return files.filter(file -> file.getFileName().toString().matches("V\\d+__.*\\.sql"))
                    .sorted(Comparator.comparingInt(TestDatabase::version))
                    .toList();
        }
    }

    private static int version(Path migration) {
        String name = migration.getFileName().toString();
        return Integer.parseInt(name.substring(1, name.indexOf("__")));
    }
}
