package app.shinka.domain.account;

import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Löscht Konten mit Löschanfrage endgültig (E7, ADR 0017). Läuft regelmäßig als Wartungsaufgabe.
 *
 * <p>Erst die Identitäten beim Anmeldedienst, dann Konto und alle Daten in einer Transaktion: In der
 * Datenbank hängt jede Tabelle mit {@code user_id} per {@code ON DELETE CASCADE} am Konto. Scheitert
 * der Anmeldedienst, bleibt das Konto gesperrt und wird beim nächsten Lauf erneut versucht.
 * Ein zweiter Lauf findet nichts mehr; nichts wird doppelt gelöscht.
 */
public final class AccountPurge {

    private final AccountStore store;
    private final IdentityProviderAdmin provider;
    private final Clock clock;
    private final Duration grace;

    public AccountPurge(AccountStore store, IdentityProviderAdmin provider, Clock clock, Duration grace) {
        this.store = Objects.requireNonNull(store, "store");
        this.provider = Objects.requireNonNull(provider, "provider");
        this.clock = Objects.requireNonNull(clock, "clock");
        if (grace.isNegative()) {
            throw new IllegalArgumentException("Die Frist bis zur Löschung kann nicht negativ sein");
        }
        this.grace = grace;
    }

    public record Result(int purged, int retryLater) {
    }

    public Result run(int limit) {
        List<UUID> due = store.dueForPurge(clock.instant().minus(grace), limit);
        int purged = 0;
        int retryLater = 0;
        for (UUID userId : due) {
            try {
                store.identitiesOf(userId).forEach(provider::deleteUser);
            } catch (RuntimeException providerFailure) {
                retryLater++;
                continue;
            }
            if (store.purge(userId)) {
                purged++;
            }
        }
        return new Result(purged, retryLater);
    }
}
