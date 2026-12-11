package app.shinka.api;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Optional;
import java.util.Properties;
import java.util.UUID;

/**
 * PostgreSQL für die Spring-Tests: dieselben Variablen wie in {@code shinka-persistence}
 * ({@code SHINKA_TEST_JDBC_URL} und Zugangsdaten). Je Testlauf entsteht ein eigenes Schema, in das
 * Flyway beim Start migriert; am Ende wird es entfernt. Ohne Datenbank überspringen die Tests, außer in
 * der CI: Dort ist eine fehlende Datenbank ein Fehler, damit nichts still ungeprüft bleibt.
 */
public final class IntegrationDatabase {

    private static final Optional<IntegrationDatabase> INSTANCE = create();

    private final String url;
    private final String user;
    private final String password;
    private final String schema = "app_it_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

    private IntegrationDatabase(String url, String user, String password) {
        this.url = url;
        this.user = user;
        this.password = password;
    }

    public static Optional<IntegrationDatabase> get() {
        return INSTANCE;
    }

    /** Ob die CI läuft; GitHub Actions setzt {@code CI=true}. */
    public static boolean inCi() {
        return "true".equalsIgnoreCase(System.getenv("CI"));
    }

    public String jdbcUrl() {
        return url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;
    }

    public String user() {
        return user;
    }

    public String password() {
        return password;
    }

    private static Optional<IntegrationDatabase> create() {
        String url = setting("shinka.test.jdbcUrl", "SHINKA_TEST_JDBC_URL");
        if (url == null || url.isBlank()) {
            return Optional.empty();
        }
        IntegrationDatabase database = new IntegrationDatabase(url,
                Optional.ofNullable(setting("shinka.test.dbUser", "SHINKA_TEST_DB_USER")).orElse("shinka"),
                Optional.ofNullable(setting("shinka.test.dbPassword", "SHINKA_TEST_DB_PASSWORD")).orElse("shinka-local"));
        database.execute("CREATE SCHEMA " + database.schema);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> database.execute("DROP SCHEMA IF EXISTS "
                + database.schema + " CASCADE")));
        return Optional.of(database);
    }

    private void execute(String sql) {
        Properties credentials = new Properties();
        credentials.setProperty("user", user);
        credentials.setProperty("password", password);
        try (Connection connection = DriverManager.getConnection(url, credentials);
                Statement statement = connection.createStatement()) {
            statement.execute(sql);
        } catch (SQLException error) {
            throw new IllegalStateException("Testschema nicht anlegbar (SQLState " + error.getSQLState() + ")", error);
        }
    }

    private static String setting(String property, String variable) {
        return Optional.ofNullable(System.getProperty(property)).orElse(System.getenv(variable));
    }
}
