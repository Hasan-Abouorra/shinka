package app.shinka.api.account;

import app.shinka.domain.account.AccountPurge;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Endgültige Kontolöschung (E7, ADR 0017): direkt nach der Löschanfrage und erneut durch die
 * Wartungsaufgabe, jedes Konto in einer eigenen Transaktion. So hält ein gescheitertes Konto die übrigen
 * nicht auf. Jeder gescheiterte Versuch wird am Konto vermerkt und protokolliert; steht eine Löschung
 * länger als eine Stunde aus, meldet das Protokoll einen Fehler.
 *
 * <p>Mehrere Instanzen und die Löschanfrage selbst dürfen gleichzeitig laufen: Jeder Versuch reserviert
 * sein Konto bis zum Ende seiner Transaktion ({@link AccountPurge#purge}); ein Konto, das gerade ein
 * anderer Lauf löscht, wird übersprungen. Bricht ein Lauf ab, endet mit seiner Transaktion auch die
 * Reservierung, und die Löschanfrage bleibt für den nächsten Lauf stehen.
 *
 * <p>Nach einer Löschung schreibt das Protokoll eine Löschquittung mit der internen Nutzer-ID, nie mit
 * Identität oder Inhalten. Mit ihr lassen sich Löschungen wiederholen, falls ein Backup aus der Zeit
 * davor zurückgespielt wird.
 */
@Component
public class AccountDeletion {

    static final Duration OVERDUE_AFTER = Duration.ofHours(1);
    private static final Logger LOG = LoggerFactory.getLogger(AccountDeletion.class);

    private final AccountPurge purge;
    private final TransactionTemplate transactions;

    public AccountDeletion(AccountPurge purge, TransactionTemplate transactions) {
        this.purge = Objects.requireNonNull(purge, "purge");
        this.transactions = Objects.requireNonNull(transactions, "transactions");
    }

    /** Ergebnis eines Laufs über alle anstehenden Löschungen; {@code inProgress}: von einem anderen Lauf gelöscht. */
    public record Report(int purged, int retryLater, int inProgress, int overdue) {
    }

    /** Löscht ein Konto mit Löschanfrage endgültig; scheitert es, wird der Versuch vermerkt. */
    public AccountPurge.Outcome purgeNow(UUID userId) {
        AccountPurge.Outcome outcome;
        try {
            outcome = transactions.execute(status -> purge.purge(userId));
        } catch (RuntimeException failure) {
            LOG.warn("Kontolöschung gescheitert ({}), neuer Versuch mit der Wartungsaufgabe: {}",
                    failure.getClass().getSimpleName(), userId);
            recordFailure(userId);
            return AccountPurge.Outcome.RETRY_LATER;
        }
        if (outcome == AccountPurge.Outcome.PURGED) {
            LOG.info("Löschquittung: Konto {} endgültig gelöscht", userId);
        } else if (outcome == AccountPurge.Outcome.RETRY_LATER) {
            LOG.warn("Anmeldedienst hat nicht gelöscht, neuer Versuch mit der Wartungsaufgabe: {}", userId);
        }
        return outcome;
    }

    /** Wiederholt alle anstehenden Löschungen, höchstens {@code limit}, und meldet hängende. */
    public Report purgePending(int limit) {
        List<UUID> pending = transactions.execute(status -> purge.pending(limit));
        int purged = 0;
        int retryLater = 0;
        int inProgress = 0;
        for (UUID userId : pending) {
            switch (purgeNow(userId)) {
                case PURGED -> purged++;
                case RETRY_LATER -> retryLater++;
                case IN_PROGRESS -> inProgress++;
                case NOT_REQUESTED -> {
                    // gleichzeitig gelöscht: nichts zu tun
                }
            }
        }
        Integer overdue = transactions.execute(status -> purge.overdue(OVERDUE_AFTER));
        int stuck = overdue == null ? 0 : overdue;
        if (stuck > 0) {
            LOG.error("{} Kontolöschungen stehen seit über einer Stunde aus (users.purge_attempts)", stuck);
        }
        return new Report(purged, retryLater, inProgress, stuck);
    }

    /**
     * Vermerkt einen Fehlversuch in eigener Transaktion. Scheitert auch das, bleibt die Löschanfrage
     * trotzdem bestehen; nur der Zähler fehlt, und die übrigen Konten des Laufs kommen weiter dran.
     */
    private void recordFailure(UUID userId) {
        try {
            transactions.executeWithoutResult(status -> purge.recordFailure(userId));
        } catch (RuntimeException notRecorded) {
            LOG.error("Fehlversuch der Kontolöschung nicht vermerkt ({}): {}",
                    notRecorded.getClass().getSimpleName(), userId);
        }
    }
}
