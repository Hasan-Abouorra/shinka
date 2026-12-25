package app.shinka.domain.sync;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Port für Tabellen mit einfachen Feldern (E9, E13). Der Adapter arbeitet in der Transaktion
 * der Anfrage; {@link #find} sperrt die Zeile ({@code SELECT … FOR UPDATE}), damit zwei
 * gleichzeitige Uploads nicht beide gegen denselben alten Stand vergleichen.
 */
public interface RowStore {

    /** Besitzer und Feldstempel einer Zeile, unabhängig vom Konto, damit fremde IDs erkannt werden. */
    Optional<StoredRow> find(String table, UUID id);

    /**
     * Ob es die Zeile für dieses Konto gibt. Der Adapter sperrt sie wie eine Prüfung des Fremdschlüssels
     * ({@code FOR KEY SHARE}), damit sie bis zum Ende der Transaktion nicht verschwindet (ADR 0037).
     */
    boolean exists(String table, UUID id, UUID userId);

    /** Legt die Zeile an. Felder, die fehlen, bekommen ihren Standardwert oder {@code null}. */
    void insert(String table, UUID id, UUID userId, Map<String, Object> fields, Map<String, FieldStamp> versions);

    /** Schreibt die übergebenen Felder und ersetzt die Stempel durch {@code versions}. */
    void update(String table, UUID id, UUID userId, Map<String, Object> fields, Map<String, FieldStamp> versions);

    /**
     * Löscht die Zeile. Für sie und für jede mitgelöschte Kindzeile bleibt ein Löschvermerk,
     * gegen den kein späterer Upload ankommt (E13). In PostgreSQL erledigt das ein Trigger.
     */
    void delete(String table, UUID id, UUID userId);

    record StoredRow(UUID userId, Map<String, FieldStamp> versions) {

        public StoredRow {
            versions = Map.copyOf(versions);
        }
    }
}
