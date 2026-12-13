package app.shinka.domain.account;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Port für Konten und Identitäten. */
public interface AccountStore {

    Optional<Account> findByIdentity(Identity identity);

    /**
     * Legt Konto und Identität an. Hat eine gleichzeitige erste Anmeldung dieselbe Identität schon
     * angelegt, entsteht kein zweites Konto: Geliefert wird das vorhandene.
     */
    Account createWithIdentity(UUID newUserId, Identity identity);

    Optional<Account> find(UUID userId);

    /** Setzt den Status auf Löschanfrage; eine wiederholte Anfrage behält den ersten Zeitpunkt. */
    Instant requestDeletion(UUID userId, Instant now);

    List<Identity> identitiesOf(UUID userId);

    /** Konten mit Löschanfrage bis einschließlich {@code requestedUntil}, älteste zuerst. */
    List<UUID> dueForPurge(Instant requestedUntil, int limit);

    /** Löscht das Konto samt allen Daten, nur wenn die Löschung angefragt ist. */
    boolean purge(UUID userId);

    /** Vermerkt einen gescheiterten Löschversuch: Zahl der Versuche und Zeitpunkt des letzten. */
    void recordPurgeFailure(UUID userId, Instant at);

    /** Wie viele Konten mit Löschanfrage bis einschließlich {@code requestedUntil} noch bestehen. */
    int countPendingDeletions(Instant requestedUntil);
}
