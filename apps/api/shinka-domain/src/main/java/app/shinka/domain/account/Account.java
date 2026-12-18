package app.shinka.domain.account;

import java.util.Objects;
import java.util.UUID;

/** Konto mit eigener ID, unabhängig vom Anmeldedienst (E2). */
public record Account(UUID id, AccountStatus status) {

    public Account {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(status, "status");
    }

    public boolean active() {
        return status == AccountStatus.ACTIVE;
    }
}
