package app.shinka.domain.account;

import app.shinka.domain.sync.AccountGate;
import app.shinka.domain.sync.AccountLockedException;
import java.util.Objects;
import java.util.UUID;

/**
 * Vokabeln zusätzlich als CSV, für die Weiterverwendung in anderen Programmen (E14, ADR 0017, Punkt 9).
 * Wie der Export als JSON nur für ein aktives Konto und nur mit dessen Zeilen.
 */
public final class VocabularyExport {

    private final AccountGate accounts;
    private final VocabularyCsvReader reader;

    public VocabularyExport(AccountGate accounts, VocabularyCsvReader reader) {
        this.accounts = Objects.requireNonNull(accounts, "accounts");
        this.reader = Objects.requireNonNull(reader, "reader");
    }

    public String export(UUID userId) {
        if (!accounts.isActive(userId)) {
            throw new AccountLockedException();
        }
        return reader.exportCsv(userId);
    }
}
