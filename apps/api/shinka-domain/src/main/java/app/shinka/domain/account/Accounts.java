package app.shinka.domain.account;

import app.shinka.domain.sync.AccountLockedException;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.Ids;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import java.util.random.RandomGenerator;

/**
 * Konten (Roadmap-Schritt 2, ADR 0017). Die API kennt nur die geprüfte Identität aus dem Token;
 * die Nutzer-ID ergibt sich daraus und kommt nie aus einer Anfrage. So kann niemand mit einer
 * fremden ID Daten eines anderen Kontos erreichen.
 */
public final class Accounts {

    private final AccountStore store;
    private final DeviceRegistry devices;
    private final Clock clock;
    private final RandomGenerator random;

    public Accounts(AccountStore store, DeviceRegistry devices, Clock clock, RandomGenerator random) {
        this.store = Objects.requireNonNull(store, "store");
        this.devices = Objects.requireNonNull(devices, "devices");
        this.clock = Objects.requireNonNull(clock, "clock");
        this.random = Objects.requireNonNull(random, "random");
    }

    /** Konto zur Anmeldung; beim ersten Mal wird es angelegt. Wiederholungen ergeben dasselbe Konto. */
    public Account signIn(Identity identity) {
        return store.findByIdentity(identity)
                .orElseGet(() -> store.createWithIdentity(Ids.newUuidV7(clock.millis(), random), identity));
    }

    /** Konto für alles, was schreibt, synchronisiert oder exportiert; gesperrte Konten scheitern. */
    public Account requireActive(Identity identity) {
        Account account = signIn(identity);
        if (!account.active()) {
            throw new AccountLockedException();
        }
        return account;
    }

    /**
     * Löschanfrage: Das Konto ist sofort gesperrt, alle Geräte sind abgemeldet. Gelöscht wird es von
     * {@link AccountPurge}. Eine wiederholte Anfrage ändert nichts und liefert den ersten Zeitpunkt.
     */
    public Instant requestDeletion(UUID userId) {
        Instant requestedAt = store.requestDeletion(userId, clock.instant());
        devices.revokeAll(userId, DeviceRegistry.RevokeReason.ACCOUNT_DELETED);
        return requestedAt;
    }
}
