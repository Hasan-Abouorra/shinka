package app.shinka.domain.account;

import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Löscht Konten mit Löschanfrage endgültig (E7, ADR 0017). Es gibt keine Frist und keinen Widerruf:
 * Die Löschung beginnt direkt nach der Anfrage, die Wartungsaufgabe wiederholt gescheiterte Versuche.
 *
 * <p>Erst die Identitäten beim Anmeldedienst, was dort auch alle Sitzungen beendet, dann Konto und alle
 * Daten: In der Datenbank hängt jede Tabelle mit {@code user_id} per {@code ON DELETE CASCADE} am Konto.
 * Scheitert der Anmeldedienst, bleibt das Konto gesperrt, der Versuch wird vermerkt, und ein späterer Lauf
 * versucht es erneut. Ein weiterer Versuch findet nichts mehr; nichts wird doppelt gelöscht.
 */
public final class AccountPurge {

    private final AccountStore store;
    private final IdentityProviderAdmin provider;
    private final Clock clock;

    public AccountPurge(AccountStore store, IdentityProviderAdmin provider, Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.provider = Objects.requireNonNull(provider, "provider");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** Ausgang eines Versuchs für ein Konto. */
    public enum Outcome {
        /** Beim Anmeldedienst und in der Datenbank gelöscht. */
        PURGED,
        /** Der Anmeldedienst hat nicht gelöscht; der Versuch ist vermerkt und wird wiederholt. */
        RETRY_LATER,
        /** Ein anderer Lauf löscht das Konto gerade; bricht er ab, bleibt die Löschanfrage für den nächsten. */
        IN_PROGRESS,
        /** Kein Konto mit Löschanfrage, etwa weil es schon gelöscht ist. */
        NOT_REQUESTED
    }

    public record Result(int purged, int retryLater) {
    }

    /** Konten mit Löschanfrage, älteste zuerst. */
    public List<UUID> pending(int limit) {
        return store.dueForPurge(clock.instant(), limit);
    }

    /**
     * Löscht ein Konto mit Löschanfrage endgültig. Gehört in eine eigene Transaktion je Konto: Die
     * Reservierung des Kontos gilt bis zu deren Ende, auch während des Aufrufs beim Anmeldedienst.
     */
    public Outcome purge(UUID userId) {
        if (!store.claimForPurge(userId)) {
            boolean pending = store.find(userId).filter(account -> !account.active()).isPresent();
            return pending ? Outcome.IN_PROGRESS : Outcome.NOT_REQUESTED;
        }
        try {
            store.identitiesOf(userId).forEach(provider::deleteUser);
        } catch (RuntimeException providerFailure) {
            recordFailure(userId);
            return Outcome.RETRY_LATER;
        }
        return store.purge(userId) ? Outcome.PURGED : Outcome.NOT_REQUESTED;
    }

    /** Vermerkt einen gescheiterten Versuch, auch einen, der an der Datenbank scheiterte. */
    public void recordFailure(UUID userId) {
        store.recordPurgeFailure(userId, clock.instant());
    }

    /** Alle anstehenden Löschungen nacheinander, etwa in Tests; der Betrieb nimmt je Konto eine Transaktion. */
    public Result run(int limit) {
        int purged = 0;
        int retryLater = 0;
        for (UUID userId : pending(limit)) {
            switch (purge(userId)) {
                case PURGED -> purged++;
                case RETRY_LATER -> retryLater++;
                case IN_PROGRESS, NOT_REQUESTED -> {
                    // ein anderer Lauf löscht oder hat gelöscht: nichts zu tun
                }
            }
        }
        return new Result(purged, retryLater);
    }

    /** Konten, deren Löschung länger als {@code age} aussteht; sie brauchen Aufmerksamkeit. */
    public int overdue(Duration age) {
        return store.countPendingDeletions(clock.instant().minus(age));
    }
}
