package app.shinka.persistence;

import static app.shinka.persistence.Statements.quote;

import app.shinka.domain.account.AccountExportReader;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Export aller Daten eines Kontos als JSON (E7). Erfasst {@code users} und jede Tabelle mit {@code user_id},
 * die der {@link SchemaCatalog} kennt; neue Tabellen sind damit ohne Änderung dabei. Jede Tabelle ist eine
 * Abfrage mit {@code WHERE user_id = ?}, sortiert nach der ganzen Zeile: Jede Zeile kommt genau einmal vor,
 * und wiederholte Exporte liefern dieselben Daten.
 */
public final class JdbcAccountExport implements AccountExportReader {

    public static final String FORMAT = "shinka-export";
    public static final int VERSION = 1;

    private final ConnectionSource connections;
    private final List<String> tables;

    public JdbcAccountExport(ConnectionSource connections, SchemaCatalog catalog) {
        this.connections = Objects.requireNonNull(connections, "connections");
        this.tables = catalog.tables().stream()
                .filter(table -> table.equals("users") || catalog.hasColumn(table, "user_id"))
                .sorted()
                .toList();
    }

    @Override
    public String exportJson(UUID userId, Instant exportedAt) {
        StringBuilder json = new StringBuilder();
        json.append("{\"format\":").append(Json.write(FORMAT))
                .append(",\"version\":").append(VERSION)
                .append(",\"exportedAt\":").append(Json.write(exportedAt.toString()))
                .append(",\"userId\":").append(Json.write(userId.toString()))
                .append(",\"tables\":{");
        for (int index = 0; index < tables.size(); index++) {
            String table = tables.get(index);
            if (index > 0) {
                json.append(',');
            }
            json.append(Json.write(table)).append(':').append(rowsOf(table, userId));
        }
        return json.append("}}").toString();
    }

    private String rowsOf(String table, UUID userId) {
        String owner = table.equals("users") ? "id" : "user_id";
        String sql = "SELECT coalesce(json_agg(row_to_json(t) ORDER BY row_to_json(t)::text), '[]'::json)::text FROM "
                + quote(table) + " t WHERE t." + quote(owner) + " = ?";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, userId);
            try (ResultSet rows = statement.executeQuery()) {
                rows.next();
                return rows.getString(1);
            }
        } catch (SQLException error) {
            throw new PersistenceException("Export von " + table + " fehlgeschlagen (SQLState " + error.getSQLState() + ")",
                    error);
        }
    }
}
