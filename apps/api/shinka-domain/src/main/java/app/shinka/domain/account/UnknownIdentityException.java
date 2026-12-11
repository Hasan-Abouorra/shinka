package app.shinka.domain.account;

/**
 * Der Anmeldedienst kennt die Identität nicht mehr, etwa weil das Konto gelöscht ist und nur noch ein
 * altes Token kursiert. Es entsteht kein neues Konto; die App meldet sich ab (API: 401).
 */
public final class UnknownIdentityException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public UnknownIdentityException() {
        super("Die Identität ist beim Anmeldedienst nicht bekannt");
    }
}
