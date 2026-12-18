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

    /**
     * Setzt den Status auf Löschanfrage; eine wiederholte Anfrage behält den ersten Zeitpunkt. Leer, wenn es
     * das Konto nicht gibt, etwa weil eine gleichzeitige Löschung es gerade entfernt hat.
     */
    Optional<Instant> requestDeletion(UUID userId, Instant now);

    List<Identity> identitiesOf(UUID userId);

    /**
     * Konten mit Löschanfrage bis einschließlich {@code requestedUntil}: zuerst ohne Fehlversuch, dann die am
     * längsten nicht versuchten, sonst älteste zuerst. So hält ein dauerhaft scheiterndes Konto keins auf.
     */
    List<UUID> dueForPurge(Instant requestedUntil, int limit);

    /**
     * Reserviert ein Konto mit Löschanfrage für die laufende Transaktion, ohne zu warten. {@code false}, wenn
     * es keine Löschanfrage gibt oder ein anderer Lauf das Konto gerade löscht. Die Reservierung endet mit
     * der Transaktion, auch wenn der Prozess abbricht; die Löschanfrage selbst bleibt bis zur erfolgreichen
     * Löschung bestehen. So löscht nie mehr als ein Lauf dasselbe Konto, und kein Auftrag geht verloren.
     */
    boolean claimForPurge(UUID userId);

    /** Löscht das Konto samt allen Daten, nur wenn die Löschung angefragt ist. */
    boolean purge(UUID userId);

    /** Vermerkt einen gescheiterten Löschversuch: Zahl der Versuche und Zeitpunkt des letzten. */
    void recordPurgeFailure(UUID userId, Instant at);

    /** Wie viele Konten mit Löschanfrage bis einschließlich {@code requestedUntil} noch bestehen. */
    int countPendingDeletions(Instant requestedUntil);
}
