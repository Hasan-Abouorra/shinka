package app.shinka.domain.sync;

/** Das Konto ist gesperrt, etwa nach einer Löschanfrage; die API antwortet mit 403. */
public final class AccountLockedException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public AccountLockedException() {
        super("Das Konto ist gesperrt und darf nicht synchronisieren");
    }
}
