package app.shinka.domain.account;

/** Kontostatus wie in {@code users.status}. */
public enum AccountStatus {
    ACTIVE("active"),
    DELETION_REQUESTED("deletion_requested");

    private final String stored;

    AccountStatus(String stored) {
        this.stored = stored;
    }

    public String stored() {
        return stored;
    }

    public static AccountStatus fromStored(String value) {
        for (AccountStatus status : values()) {
            if (status.stored.equals(value)) {
                return status;
            }
        }
        throw new IllegalArgumentException("Unbekannter Kontostatus");
    }
}
