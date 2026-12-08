package app.shinka.domain.sync;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Eine Operation aus der Upload-Queue. {@code data} enthält bei PUT alle Spalten,
 * bei PATCH nur die geänderten und bei DELETE nichts. JSON-{@code null} ist als
 * Wert erlaubt, etwa für Übungen mit Körpergewicht.
 *
 * <p>{@link #toString()} nennt nur Spaltennamen, nie Werte: Titel, Notizen und Nutzlasten
 * dürfen nicht in Logs oder Fehlermeldungen landen (E10, ADR 0012).
 */
public record UploadOperation(OpType op, String table, UUID id, Map<String, Object> data) {

    public UploadOperation {
        Objects.requireNonNull(op, "op");
        Objects.requireNonNull(table, "table");
        Objects.requireNonNull(id, "id");
        data = data == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(data));
    }

    @Override
    public String toString() {
        return "UploadOperation[op=" + op + ", table=" + table + ", id=" + id
                + ", fields=" + new TreeSet<>(data.keySet()) + "]";
    }
}
