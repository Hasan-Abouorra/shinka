package app.shinka.api.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Herkünfte, von denen die Web-App die API im Browser aufrufen darf (ADR 0018). Ohne Eintrag erlaubt
 * die API keine Aufrufe von fremden Herkünften; die nativen Apps brauchen das nicht.
 */
@ConfigurationProperties("shinka.web")
public record WebProperties(List<String> allowedOrigins) {

    public WebProperties {
        allowedOrigins = allowedOrigins == null ? List.of()
                : allowedOrigins.stream().map(String::strip).filter(origin -> !origin.isEmpty()).toList();
        for (String origin : allowedOrigins) {
            if (!origin.matches("https?://[^/*\\s]+")) {
                throw new IllegalArgumentException(
                        "shinka.web.allowed-origins nennt Herkünfte wie https://app.example.org, ohne Pfad und ohne *: " + origin);
            }
        }
    }
}
