package app.shinka.domain.account;

import app.shinka.domain.sync.AccountGate;
import app.shinka.domain.sync.AccountLockedException;
import java.time.Clock;
import java.util.Objects;
import java.util.UUID;

/**
 * Export aller eigenen Daten (E7, DSGVO Art. 15 und 20). Die Nutzer-ID stammt aus der geprüften
 * Anmeldung; das Ergebnis enthält nur Zeilen dieses Kontos. Wiederholte Exporte liefern dieselben
 * Daten, jede Zeile genau einmal.
 */
public final class AccountExport {

    private final AccountGate accounts;
    private final AccountExportReader reader;
    private final Clock clock;

    public AccountExport(AccountGate accounts, AccountExportReader reader, Clock clock) {
        this.accounts = Objects.requireNonNull(accounts, "accounts");
        this.reader = Objects.requireNonNull(reader, "reader");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public String export(UUID userId) {
        if (!accounts.isActive(userId)) {
            throw new AccountLockedException();
        }
        return reader.exportJson(userId, clock.instant());
    }
}
