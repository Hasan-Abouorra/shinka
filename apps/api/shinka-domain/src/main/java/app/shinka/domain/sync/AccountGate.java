package app.shinka.domain.sync;

import java.util.UUID;

/** Ob ein Konto synchronisieren darf. Nach einer Löschanfrage ist es gesperrt (ADR 0017). */
@FunctionalInterface
public interface AccountGate {

    boolean isActive(UUID userId);
}
