package app.shinka.persistence;

import app.shinka.domain.account.VocabularyCsvReader;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Vokabeln eines Kontos als CSV nach RFC 4180 (E14, ADR 0017, Punkt 9; ADR 0024): eine Zeile je Eintrag mit
 * Sprache, Code, je Feld der Vorlagen eine Spalte und den Tags, durch Semikolon getrennt. Die Spalten der
 * Felder folgen den Vorlagen in der Reihenfolge der Sprachen; Felder, die eine Sprache nicht hat, bleiben
 * leer. UTF-8 mit Byte Order Mark, damit Tabellenprogramme Umlaute, Arabisch und Kanji richtig lesen.
 */
public final class JdbcVocabularyCsv implements VocabularyCsvReader {

    static final String BYTE_ORDER_MARK = "\uFEFF";
    private static final String LINE = "\r\n";

    private static final String FIELD_KEYS = """
            SELECT f.field ->> 'key'
            FROM languages l
            JOIN vocab_templates t ON t.language_id = l.id AND t.user_id = l.user_id
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(t.payload -> 'fields') = 'array' THEN t.payload -> 'fields' ELSE '[]'::jsonb END
            ) WITH ORDINALITY AS f(field, position)
            WHERE l.user_id = ?
            ORDER BY l.name, l.id, t.created_at, t.id, f.position
            """;

    private static final String ENTRIES = """
            SELECT e.id, l.name, l.code,
                   (SELECT string_agg(g.tag, ';' ORDER BY g.position)
                    FROM jsonb_array_elements_text(e.tags) WITH ORDINALITY AS g(tag, position)) AS tags,
                   f.field ->> 'key' AS key, f.field ->> 'value' AS value
            FROM vocab_entries e
            JOIN languages l ON l.id = e.language_id AND l.user_id = e.user_id
            LEFT JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(e.payload -> 'fields') = 'array' THEN e.payload -> 'fields' ELSE '[]'::jsonb END
            ) WITH ORDINALITY AS f(field, position) ON true
            WHERE e.user_id = ?
            ORDER BY l.name, l.id, e.created_at, e.id, f.position
            """;

    private final ConnectionSource connections;

    public JdbcVocabularyCsv(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    private record Entry(String language, String code, String tags, Map<String, String> fields) {
    }

    @Override
    public String exportCsv(UUID userId) {
        Set<String> keys = new LinkedHashSet<>();
        List<Entry> entries = new ArrayList<>();
        try {
            try (PreparedStatement statement = connections.current().prepareStatement(FIELD_KEYS)) {
                statement.setObject(1, userId);
                try (ResultSet rows = statement.executeQuery()) {
                    while (rows.next()) {
                        String key = rows.getString(1);
                        if (key != null) {
                            keys.add(key);
                        }
                    }
                }
            }
            try (PreparedStatement statement = connections.current().prepareStatement(ENTRIES)) {
                statement.setObject(1, userId);
                try (ResultSet rows = statement.executeQuery()) {
                    UUID current = null;
                    Entry entry = null;
                    while (rows.next()) {
                        UUID id = rows.getObject(1, UUID.class);
                        if (!id.equals(current)) {
                            current = id;
                            entry = new Entry(rows.getString(2), rows.getString(3), rows.getString(4), new LinkedHashMap<>());
                            entries.add(entry);
                        }
                        String key = rows.getString(5);
                        if (key != null) {
                            keys.add(key);
                            entry.fields().put(key, rows.getString(6));
                        }
                    }
                }
            }
        } catch (SQLException error) {
            throw new PersistenceException("Export der Vokabeln fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
        }
        StringBuilder csv = new StringBuilder(BYTE_ORDER_MARK);
        List<String> header = new ArrayList<>(List.of("language", "code"));
        header.addAll(keys);
        header.add("tags");
        appendRow(csv, header);
        for (Entry entry : entries) {
            List<String> row = new ArrayList<>(List.of(entry.language(), entry.code()));
            for (String key : keys) {
                row.add(entry.fields().getOrDefault(key, ""));
            }
            row.add(entry.tags() == null ? "" : entry.tags());
            appendRow(csv, row);
        }
        return csv.toString();
    }

    private static void appendRow(StringBuilder csv, List<String> cells) {
        for (int index = 0; index < cells.size(); index++) {
            if (index > 0) {
                csv.append(',');
            }
            csv.append(cell(cells.get(index)));
        }
        csv.append(LINE);
    }

    /** Ein Feld nach RFC 4180: in Anführungszeichen, sobald es Komma, Anführungszeichen, Zeilenumbruch oder Randleerzeichen enthält. */
    static String cell(String value) {
        String text = value == null ? "" : value;
        boolean quote = text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")
                || (!text.isEmpty() && (Character.isWhitespace(text.charAt(0)) || Character.isWhitespace(text.charAt(text.length() - 1))));
        return quote ? "\"" + text.replace("\"", "\"\"") + "\"" : text;
    }
}
