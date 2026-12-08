package app.shinka.domain.account;

/**
 * Löscht die Identität beim Anmeldedienst, etwa den Nutzer bei Supabase Auth. Muss idempotent sein:
 * Eine schon gelöschte Identität ist kein Fehler.
 */
@FunctionalInterface
public interface IdentityProviderAdmin {

    void deleteUser(Identity identity);
}
