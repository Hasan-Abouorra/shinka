package app.shinka.api.account;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Kontolöschung (E7, ADR 0017): wie viele anstehende Löschungen ein Lauf der Wartungsaufgabe höchstens
 * wiederholt. Eine Frist gibt es nicht; gelöscht wird direkt nach der Anfrage.
 */
@ConfigurationProperties("shinka.accounts")
public record AccountProperties(int purgeBatchSize) {

    public AccountProperties {
        if (purgeBatchSize < 1) {
            throw new IllegalArgumentException("shinka.accounts.purge-batch-size muss mindestens 1 sein");
        }
    }
}
