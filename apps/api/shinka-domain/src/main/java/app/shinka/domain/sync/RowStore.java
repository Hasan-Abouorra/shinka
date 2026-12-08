package app.shinka.domain.sync;

import java.util.Map;
import java.util.UUID;

/** Port für Tabellen mit einfachen Feldern. Jede Methode wirkt nur auf Zeilen des Nutzers. */
public interface RowStore {

    /**
     * Legt die Zeile an oder ersetzt sie vollständig.
     *
     * @return {@code false}, wenn die ID bereits einem anderen Konto gehört
     */
    boolean upsert(String table, UUID id, UUID userId, Map<String, Object> data);

    /**
     * Ändert nur die übergebenen Felder.
     *
     * @return {@code false}, wenn die Zeile nicht (mehr) existiert
     */
    boolean patch(String table, UUID id, UUID userId, Map<String, Object> fields);

    /** Löscht die Zeile; eine fehlende Zeile ist kein Fehler. */
    void delete(String table, UUID id, UUID userId);
}
