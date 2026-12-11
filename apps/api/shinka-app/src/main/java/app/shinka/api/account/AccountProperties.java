package app.shinka.api.account;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Kontolöschung (E7, ADR 0017): Frist zwischen Löschanfrage und endgültiger Löschung und wie viele
 * Konten ein Lauf der Wartungsaufgabe höchstens löscht.
 */
@ConfigurationProperties("shinka.accounts")
public record AccountProperties(Duration deletionGrace, int purgeBatchSize) {

    public AccountProperties {
        if (deletionGrace == null || deletionGrace.isNegative()) {
            throw new IllegalArgumentException("shinka.accounts.deletion-grace fehlt oder ist negativ");
        }
        if (purgeBatchSize < 1) {
            throw new IllegalArgumentException("shinka.accounts.purge-batch-size muss mindestens 1 sein");
        }
    }
}
