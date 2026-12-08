package app.shinka.domain.sync;

/**
 * Antwort des Servers je Operation. Abgelehnte Operationen blockieren die
 * Upload-Queue nicht; ihr Grund landet in {@code upload_errors}.
 */
public enum UploadStatus {
    /** Übernommen, ganz oder für einen Teil der Felder. */
    APPLIED,
    /** Ereignis-ID oder fachlicher Schlüssel war schon bekannt; nichts geändert (R1). */
    DUPLICATE,
    /** Änderung an einer gelöschten Zeile; die Löschung gewinnt (E13). */
    IGNORED_DELETED,
    /** Jedes Feld war auf dem Server schon gleich alt oder neuer; nichts geändert (E9). */
    IGNORED_STALE,
    /** Ungültig oder nicht erlaubt. */
    REJECTED
}
