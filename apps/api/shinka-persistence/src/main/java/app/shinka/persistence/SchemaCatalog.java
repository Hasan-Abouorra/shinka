package app.shinka.persistence;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Tabellen, Spalten und Typen des aktuellen Schemas, einmal beim Start gelesen. Spaltennamen in
 * SQL stammen nur von hier, nie aus einem Upload: Ein unbekannter Name wird abgelehnt, nicht eingesetzt.
 */
public final class SchemaCatalog {

    private final Map<String, Map<String, String>> columns;

    private SchemaCatalog(Map<String, Map<String, String>> columns) {
        this.columns = columns;
    }

    public static SchemaCatalog load(Connection connection) throws SQLException {
        String sql = "SELECT table_name, column_name, udt_name FROM information_schema.columns "
                + "WHERE table_schema = current_schema() ORDER BY table_name, ordinal_position";
        Map<String, Map<String, String>> columns = new LinkedHashMap<>();
        try (PreparedStatement statement = connection.prepareStatement(sql);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                columns.computeIfAbsent(rows.getString(1), table -> new LinkedHashMap<>())
                        .put(rows.getString(2), rows.getString(3));
            }
        }
        columns.replaceAll((table, typed) -> Collections.unmodifiableMap(typed));
        return new SchemaCatalog(Collections.unmodifiableMap(columns));
    }

    public boolean hasTable(String table) {
        return columns.containsKey(table);
    }

    public boolean hasColumn(String table, String column) {
        return columns.getOrDefault(table, Map.of()).containsKey(column);
    }

    /** Typname für eine Umwandlung in SQL, etwa {@code jsonb}, {@code timestamptz} oder {@code int4}. */
    public Optional<String> typeOf(String table, String column) {
        return Optional.ofNullable(columns.getOrDefault(table, Map.of()).get(column))
                .filter(type -> type.matches("[a-z][a-z0-9_]{0,62}"));
    }

    public Set<String> tables() {
        return columns.keySet();
    }

    public Set<String> columnsOf(String table) {
        return columns.getOrDefault(table, Map.of()).keySet();
    }
}
