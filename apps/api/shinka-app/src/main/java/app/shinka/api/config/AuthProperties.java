package app.shinka.api.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Prüfung der Tokens des Anmeldedienstes (E2, ADR 0002): öffentliche Schlüssel, Aussteller,
 * Zielgruppe und erlaubte Signaturverfahren. Symmetrische Verfahren wie HS256 sind ausgeschlossen.
 */
@ConfigurationProperties("shinka.auth")
public record AuthProperties(String jwksUri, String issuer, String audience, List<String> algorithms) {

    public AuthProperties {
        jwksUri = required(jwksUri, "shinka.auth.jwks-uri");
        issuer = required(issuer, "shinka.auth.issuer");
        audience = required(audience, "shinka.auth.audience");
        if (algorithms == null || algorithms.isEmpty()) {
            throw new IllegalArgumentException("shinka.auth.algorithms braucht mindestens ein Verfahren");
        }
        algorithms = algorithms.stream().map(String::strip).toList();
        for (String algorithm : algorithms) {
            if (!algorithm.matches("(RS|ES|PS)(256|384|512)")) {
                throw new IllegalArgumentException("Nur asymmetrische Signaturverfahren sind erlaubt, nicht " + algorithm);
            }
        }
    }

    static String required(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " fehlt");
        }
        return value.strip();
    }
}
