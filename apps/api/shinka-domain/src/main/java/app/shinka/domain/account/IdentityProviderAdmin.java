package app.shinka.domain.account;

/**
 * Verwaltung beim Anmeldedienst, etwa bei Supabase Auth (ADR 0017). Beide Aufrufe sind idempotent.
 */
public interface IdentityProviderAdmin {

    /**
     * Ob der Anmeldedienst die Identität noch kennt. Nur dann entsteht ein neues Konto: Ein Token aus der
     * Zeit vor einer Kontolöschung bleibt bis zu seinem Ablauf gültig, darf aber kein Konto zurückbringen.
     */
    boolean exists(Identity identity);

    /** Löscht die Identität beim Anmeldedienst. Eine schon gelöschte Identität ist kein Fehler. */
    void deleteUser(Identity identity);
}
