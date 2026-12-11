package app.shinka.api.account;

import app.shinka.domain.account.Account;
import app.shinka.domain.account.Accounts;
import app.shinka.domain.account.Identity;
import app.shinka.domain.sync.DeviceRevokedException;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Das Konto zur geprüften Anmeldung (ADR 0017). Die Nutzer-ID kommt nie aus der Anfrage, nur aus dem
 * Token: Aussteller ({@code iss}) und Kennung ({@code sub}) ergeben die Identität. Jede Arbeit läuft in
 * einer Transaktion, zusammen mit der Prüfung des Kontos.
 */
@Component
public class CurrentAccount {

    private final Accounts accounts;
    private final TransactionTemplate transactions;

    public CurrentAccount(Accounts accounts, TransactionTemplate transactions) {
        this.accounts = Objects.requireNonNull(accounts, "accounts");
        this.transactions = Objects.requireNonNull(transactions, "transactions");
    }

    public static Identity identity(Jwt jwt) {
        return new Identity(jwt.getClaimAsString(JwtClaimNames.ISS), jwt.getSubject());
    }

    /** Konto holen oder beim ersten Mal anlegen. */
    public Account signIn(Jwt jwt) {
        return transactions.execute(status -> accounts.signIn(identity(jwt)));
    }

    /**
     * Arbeit als aktives Konto; ein gesperrtes Konto scheitert, bevor etwas geschieht. Scheitert die
     * Arbeit an einem abgemeldeten Gerät, endet die Transaktion trotzdem regulär: So bleibt gespeichert,
     * dass ein Gerät nach 180 Tagen ohne Kontakt dabei ausgemustert wurde. Erst danach kommt der Fehler (409).
     * Domäne und Datenbank schreiben vor dieser Ausnahme nichts anderes.
     */
    public <T> T asActive(Jwt jwt, Function<UUID, T> work) {
        Attempt<T> attempt = transactions.execute(status -> {
            UUID userId = accounts.requireActive(identity(jwt)).id();
            try {
                return new Attempt<>(work.apply(userId), null);
            } catch (DeviceRevokedException revoked) {
                return new Attempt<>(null, revoked);
            }
        });
        if (attempt.revoked() != null) {
            throw attempt.revoked();
        }
        return attempt.value();
    }

    private record Attempt<T>(T value, DeviceRevokedException revoked) {
    }

    /** Löschanfrage; leer, wenn es zur Anmeldung kein Konto gibt. */
    public Optional<Instant> requestDeletion(Jwt jwt) {
        return transactions.execute(status -> accounts.requestDeletion(identity(jwt)));
    }
}
