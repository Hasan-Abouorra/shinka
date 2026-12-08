package app.shinka.persistence;

import app.shinka.domain.sync.StoreRejection;
import java.sql.SQLException;
import java.util.Objects;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;

/**
 * Übersetzt Fehler der Datenbank. Datenfehler (SQLState-Klassen 22 und 23) lehnen nur die einzelne
 * Operation ab; alles andere bricht die Anfrage ab.
 *
 * <p>Gründe entstehen nur aus Namen von Prüfungen, Tabellen und Spalten, nie aus der Meldung der
 * Datenbank: Deren Detail kann die ganze Zeile samt Inhalten enthalten (E10, ADR 0012).
 */
final class SqlErrors {

    private SqlErrors() {
    }

    static RuntimeException translate(SQLException error, String action) {
        String state = Objects.toString(error.getSQLState(), "");
        if (state.startsWith("22") || state.startsWith("23")) {
            return new StoreRejection(reasonFor(state, error));
        }
        return new PersistenceException(action + " fehlgeschlagen (SQLState " + state + ")", error);
    }

    static String reasonFor(String state, SQLException error) {
        ServerErrorMessage server = error instanceof PSQLException psql ? psql.getServerErrorMessage() : null;
        String constraint = server == null ? null : server.getConstraint();
        String table = server == null ? null : server.getTable();
        String column = server == null ? null : server.getColumn();
        return switch (state) {
            case "23514" -> "Prüfung nicht erfüllt: " + name(constraint);
            case "23502" -> "Pflichtfeld fehlt: " + name(table) + "." + name(column);
            case "23503" -> "Verweis auf eine Zeile, die es nicht gibt: " + name(constraint);
            case "23505" -> "Wert ist schon vergeben: " + name(constraint);
            default -> state.startsWith("22")
                    ? "Ungültiger Wert (SQLState " + state + ")"
                    : "Integritätsregel verletzt (SQLState " + state + ")";
        };
    }

    /** Nur einfache Bezeichner; alles andere könnte Text des Nutzers sein. */
    static String name(String identifier) {
        return identifier != null && identifier.matches("[A-Za-z_][A-Za-z0-9_]{0,62}") ? identifier : "unbekannt";
    }
}
