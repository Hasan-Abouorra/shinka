package app.shinka.persistence;

import static app.shinka.persistence.Statements.quote;
import static app.shinka.persistence.Statements.shown;

import app.shinka.domain.sync.FieldGroups;
import app.shinka.domain.sync.FieldStamp;
import app.shinka.domain.sync.RowStore;
import app.shinka.domain.sync.StoreRejection;
import app.shinka.domain.sync.SyncPolicy;
import app.shinka.domain.sync.SyncTables;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Tabellen mit einfachen Feldern in PostgreSQL (E9, E13). Läuft in der Transaktion der Anfrage.
 *
 * <ul>
 *   <li>{@link #find} sperrt die Zeile mit {@code FOR UPDATE}, bis die Transaktion endet; {@link #exists} nur
 *       mit {@code FOR KEY SHARE}, wie eine Prüfung des Fremdschlüssels.</li>
 *   <li>Spaltennamen kommen aus dem {@link SchemaCatalog}; Werte gehen als Parameter hinein.</li>
 *   <li>{@code payload_version} setzt der Adapter aus {@code payload.v}, {@code updated_at} die Datenbank.</li>
 *   <li>Löschvermerke schreibt der Trigger in V1, auch für Zeilen, die per Kaskade verschwinden.</li>
 * </ul>
 */
public final class JdbcRowStore implements RowStore {

    private final ConnectionSource connections;
    private final SchemaCatalog catalog;

    public JdbcRowStore(ConnectionSource connections, SchemaCatalog catalog) {
        this.connections = Objects.requireNonNull(connections, "connections");
        this.catalog = Objects.requireNonNull(catalog, "catalog");
    }

    @Override
    public Optional<StoredRow> find(String table, UUID id) {
        String sql = "SELECT t.user_id, v.key, v.value FROM " + quote(writable(table)) + " t "
                + "LEFT JOIN LATERAL jsonb_each_text(t.field_versions) v ON true "
                + "WHERE t.id = ? FOR UPDATE OF t";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, id);
            try (ResultSet rows = statement.executeQuery()) {
                UUID owner = null;
                Map<String, FieldStamp> versions = new TreeMap<>();
                while (rows.next()) {
                    owner = rows.getObject(1, UUID.class);
                    String key = rows.getString(2);
                    if (key != null) {
                        versions.put(key, FieldStamp.parse(rows.getString(3)).orElseThrow(
                                () -> new PersistenceException("Gespeicherter Stempel ist ungültig: " + table, null)));
                    }
                }
                return owner == null ? Optional.empty() : Optional.of(new StoredRow(owner, versions));
            }
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Zeile lesen");
        }
    }

    @Override
    public boolean exists(String table, UUID id, UUID userId) {
        String sql = "SELECT 1 FROM " + quote(writable(table)) + " WHERE id = ? AND user_id = ? FOR KEY SHARE";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, id);
            statement.setObject(2, userId);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next();
            }
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Verweis prüfen");
        }
    }

    @Override
    public void insert(String table, UUID id, UUID userId, Map<String, Object> fields, Map<String, FieldStamp> versions) {
        String name = writable(table);
        List<String> columns = new ArrayList<>(List.of("id", "user_id", "field_versions"));
        List<String> placeholders = new ArrayList<>(List.of("?", "?", "?::jsonb"));
        List<Object> values = new ArrayList<>(List.of(id, userId, versionsJson(versions)));
        fields.forEach((column, value) -> {
            String type = columnType(name, column);
            columns.add(column);
            placeholders.add("?::" + type);
            values.add(Statements.text(name, column, type, value));
        });
        payloadVersion(name, fields).ifPresent(version -> {
            columns.add("payload_version");
            placeholders.add("?");
            values.add(version);
        });
        String sql = "INSERT INTO " + quote(name)
                + " (" + columns.stream().map(Statements::quote).collect(Collectors.joining(", ")) + ")"
                + " VALUES (" + String.join(", ", placeholders) + ")";
        execute(sql, values, "Zeile anlegen");
    }

    @Override
    public void update(String table, UUID id, UUID userId, Map<String, Object> fields, Map<String, FieldStamp> versions) {
        String name = writable(table);
        List<String> assignments = new ArrayList<>();
        List<Object> values = new ArrayList<>();
        fields.forEach((column, value) -> {
            String type = columnType(name, column);
            assignments.add(quote(column) + " = ?::" + type);
            values.add(Statements.text(name, column, type, value));
        });
        payloadVersion(name, fields).ifPresent(version -> {
            assignments.add(quote("payload_version") + " = ?");
            values.add(version);
        });
        assignments.add(quote("field_versions") + " = ?::jsonb");
        values.add(versionsJson(versions));
        if (catalog.hasColumn(name, "updated_at")) {
            assignments.add(quote("updated_at") + " = now()");
        }
        values.add(id);
        values.add(userId);
        String sql = "UPDATE " + quote(name) + " SET " + String.join(", ", assignments) + " WHERE id = ? AND user_id = ?";
        if (execute(sql, values, "Zeile ändern") != 1) {
            throw new PersistenceException("Die gesperrte Zeile fehlt beim Ändern: " + name, null);
        }
    }

    @Override
    public void delete(String table, UUID id, UUID userId) {
        execute("DELETE FROM " + quote(writable(table)) + " WHERE id = ? AND user_id = ?", List.of(id, userId),
                "Zeile löschen");
    }

    private String writable(String table) {
        if (SyncTables.policyOf(table).orElse(null) != SyncPolicy.FIELDS_LWW || !catalog.hasTable(table)) {
            throw new StoreRejection("Tabelle lässt sich nicht beschreiben: " + shown(table));
        }
        return table;
    }

    private String columnType(String table, String column) {
        if (FieldGroups.UNSTAMPED.contains(column)) {
            throw new StoreRejection("Spalte schreibt nur der Server: " + column);
        }
        return catalog.typeOf(table, column)
                .orElseThrow(() -> new StoreRejection("Unbekannte Spalte: " + table + "." + shown(column)));
    }

    /** Version der Nutzlast aus {@code payload.v}, für Tabellen mit Nutzlast. */
    private Optional<Integer> payloadVersion(String table, Map<String, Object> fields) {
        if (!catalog.hasColumn(table, "payload_version") || !(fields.get("payload") instanceof Map<?, ?> payload)) {
            return Optional.empty();
        }
        return payload.get("v") instanceof Number version && version.doubleValue() == version.intValue()
                ? Optional.of(version.intValue())
                : Optional.empty();
    }

    private static String versionsJson(Map<String, FieldStamp> versions) {
        Map<String, Object> texts = new TreeMap<>();
        versions.forEach((key, stamp) -> texts.put(key, stamp.text()));
        return Json.write(texts);
    }

    private int execute(String sql, List<Object> values, String action) {
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            Statements.bind(statement, values);
            return statement.executeUpdate();
        } catch (SQLException error) {
            throw SqlErrors.translate(error, action);
        }
    }
}
