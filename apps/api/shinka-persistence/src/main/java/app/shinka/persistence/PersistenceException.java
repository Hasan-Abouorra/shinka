package app.shinka.persistence;

/**
 * Fehler der Infrastruktur, etwa eine verlorene Verbindung. Anders als eine Ablehnung trifft er
 * die ganze Anfrage: Die Transaktion wird zurückgerollt, und die App versucht es später erneut.
 */
public final class PersistenceException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public PersistenceException(String message, Throwable cause) {
        super(message, cause);
    }
}
