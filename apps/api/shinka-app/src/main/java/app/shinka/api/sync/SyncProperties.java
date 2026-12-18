package app.shinka.api.sync;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Sync-Tokens für PowerSync (ADR 0002): Zielgruppe ({@code aud}, die URL der PowerSync-Instanz),
 * Aussteller ({@code iss}, die URL dieser API), privater Signaturschlüssel als JWK und Gültigkeit.
 * Für einen Schlüsselwechsel nennt {@code additionalPublicKeys} weitere öffentliche Schlüssel als
 * JWK Set, die das JWKS neben dem aktuellen veröffentlicht.
 */
@ConfigurationProperties("shinka.sync")
public record SyncProperties(String audience, String issuer, String signingKey, String additionalPublicKeys,
        Duration tokenLifetime) {

    public SyncProperties {
        audience = required(audience, "shinka.sync.audience");
        issuer = required(issuer, "shinka.sync.issuer");
        signingKey = required(signingKey, "shinka.sync.signing-key");
        additionalPublicKeys = additionalPublicKeys == null ? "" : additionalPublicKeys.strip();
        if (tokenLifetime == null) {
            throw new IllegalArgumentException("shinka.sync.token-lifetime fehlt");
        }
    }

    private static String required(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " fehlt");
        }
        return value.strip();
    }

    @Override
    public String toString() {
        return "SyncProperties[audience=" + audience + ", issuer=" + issuer + ", tokenLifetime=" + tokenLifetime + "]";
    }
}
