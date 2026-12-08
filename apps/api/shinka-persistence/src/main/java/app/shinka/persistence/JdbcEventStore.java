package app.shinka.persistence;

import static app.shinka.persistence.Statements.quote;
import static app.shinka.persistence.Statements.shown;

import app.shinka.domain.sync.EventStore;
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
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Tabellen, in die nur angehängt wird (R1). Eine bekannte ID oder ein belegter fachlicher Schlüssel
 * ändern nichts; das entscheidet die Datenbank mit {@code ON CONFLICT DO NOTHING}.
 */
public final class JdbcEventStore implements EventStore {

    /** Spalten, die nicht aus dem Upload kommen: Schlüssel, Besitz, Empfangszeit und der nachgerechnete Schlüssel. */
    private static final Set<String> SERVER_COLUMNS = Set.of("id", "user_id", "received_at", "dedup_key");

    private final ConnectionSource connections;
    private final SchemaCatalog catalog;

    public JdbcEventStore(ConnectionSource connections, SchemaCatalog catalog) {
        this.connections = Objects.requireNonNull(connections, "connections");
        this.catalog = Objects.requireNonNull(catalog, "catalog");
    }

    @Override
    public AppendResult append(String table, UUID id, UUID userId, String dedupKey, Map<String, Object> data) {
        if (SyncTables.policyOf(table).orElse(null) != SyncPolicy.APPEND_ONLY || !catalog.hasTable(table)) {
            throw new StoreRejection("Tabelle lässt sich nicht beschreiben: " + shown(table));
        }
        List<String> columns = new ArrayList<>(List.of("id", "user_id"));
        List<String> placeholders = new ArrayList<>(List.of("?", "?"));
        List<Object> values = new ArrayList<>(List.of(id, userId));
        if (catalog.hasColumn(table, "dedup_key")) {
            columns.add("dedup_key");
            placeholders.add("?");
            values.add(dedupKey);
        }
        data.forEach((column, value) -> {
            if (SERVER_COLUMNS.contains(column)) {
                return;
            }
            String type = catalog.typeOf(table, column)
                    .orElseThrow(() -> new StoreRejection("Unbekannte Spalte: " + table + "." + shown(column)));
            columns.add(column);
            placeholders.add("?::" + type);
            values.add(Statements.text(table, column, type, value));
        });
        String sql = "INSERT INTO " + quote(table)
                + " (" + columns.stream().map(Statements::quote).collect(Collectors.joining(", ")) + ")"
                + " VALUES (" + String.join(", ", placeholders) + ") ON CONFLICT DO NOTHING";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            Statements.bind(statement, values);
            if (statement.executeUpdate() == 1) {
                return AppendResult.APPENDED;
            }
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Ereignis anhängen");
        }
        return idExists(table, id) ? AppendResult.DUPLICATE_ID : AppendResult.DUPLICATE_KEY;
    }

    private boolean idExists(String table, UUID id) {
        try (PreparedStatement statement = connections.current()
                .prepareStatement("SELECT 1 FROM " + quote(table) + " WHERE id = ?")) {
            statement.setObject(1, id);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next();
            }
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Ereignis suchen");
        }
    }
}
