package app.shinka.persistence;

import app.shinka.domain.sync.StoreRejection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Types;
import java.util.List;
import java.util.UUID;

/** Bausteine für Anweisungen: Bezeichner, Werte als Text mit Umwandlung in SQL, Parameter. */
final class Statements {

    private Statements() {
    }

    static String quote(String identifier) {
        return '"' + identifier.replace("\"", "\"\"") + '"';
    }

    /**
     * Ein Wert für eine Spalte als Text; SQL wandelt ihn mit {@code ?::typ} um. So prüft PostgreSQL
     * Datum, Zeitpunkt, Zahl und UUID selbst, und jede Abweichung wird zu einer Ablehnung.
     */
    static String text(String table, String column, String type, Object value) {
        if (value == null) {
            return null;
        }
        if (type.equals("jsonb") || type.equals("json")) {
            return Json.write(value);
        }
        return switch (value) {
            case String text -> text;
            case Boolean flag -> flag.toString();
            case Number number -> number.toString();
            default -> throw new StoreRejection("Spalte " + table + "." + column + " erwartet einen einfachen Wert");
        };
    }

    static void bind(PreparedStatement statement, List<Object> values) throws SQLException {
        for (int index = 0; index < values.size(); index++) {
            Object value = values.get(index);
            switch (value) {
                case null -> statement.setNull(index + 1, Types.VARCHAR);
                case UUID id -> statement.setObject(index + 1, id);
                case Integer number -> statement.setInt(index + 1, number);
                case String text -> statement.setString(index + 1, text);
                default -> throw new IllegalArgumentException("Nicht vorgesehener Parameter: " + value.getClass());
            }
        }
    }

    /** Ein Spaltenname aus einem Upload, nur zur Anzeige im Grund; alles Ungewöhnliche wird ersetzt. */
    static String shown(String name) {
        return name != null && name.matches("[a-z_][a-z0-9_]{0,62}") ? name : "(ungültiger Name)";
    }
}
