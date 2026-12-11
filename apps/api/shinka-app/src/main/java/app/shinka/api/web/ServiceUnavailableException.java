package app.shinka.api.web;

/**
 * Ein Dienst, den die Anfrage braucht, antwortet nicht wie erwartet, etwa der Anmeldedienst
 * (API: 503). Die Meldung nennt nur den Dienst und den Status, nie Schlüssel oder Inhalte.
 */
public final class ServiceUnavailableException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public ServiceUnavailableException(String detail) {
        super(detail);
    }

    public ServiceUnavailableException(String detail, Throwable cause) {
        super(detail, cause);
    }
}
