package app.shinka.domain.account;

import java.util.Objects;

/**
 * Eine Anmeldung, wie sie das geprüfte Token des Anmeldedienstes nennt: Aussteller ({@code iss})
 * und Kennung ({@code sub}). Mehrere Identitäten können zu einem Konto gehören.
 */
public record Identity(String provider, String subject) {

    private static final int MAX_LENGTH = 255;

    public Identity {
        Objects.requireNonNull(provider, "provider");
        Objects.requireNonNull(subject, "subject");
        if (provider.isBlank() || subject.isBlank() || provider.length() > MAX_LENGTH || subject.length() > MAX_LENGTH) {
            throw new IllegalArgumentException("Aussteller und Kennung müssen 1 bis 255 Zeichen haben");
        }
    }
}
