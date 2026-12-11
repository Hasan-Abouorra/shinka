package app.shinka.api.account;

import app.shinka.api.web.ServiceUnavailableException;
import app.shinka.domain.account.Identity;
import app.shinka.domain.account.IdentityProviderAdmin;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Objects;
import java.util.UUID;

/**
 * Supabase Auth über dessen Admin-API, ohne SDK (ADR 0002, ADR 0017). Die Adresse ergibt sich aus dem
 * geprüften Aussteller der Tokens, etwa {@code https://<projekt>.supabase.co/auth/v1}.
 *
 * <p>Ein Secret Key ({@code sb_secret_…}) steht nur im Header {@code apikey}; Supabase lehnt ihn als
 * Bearer ab. Ein alter service_role-Schlüssel ist ein JWT und geht zusätzlich als Bearer mit.
 * Weder der Schlüssel noch Antworten landen in Meldungen.
 */
public final class SupabaseAdmin implements IdentityProviderAdmin {

    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    private static final String HARD_DELETE = "{\"should_soft_delete\":false}";

    private final HttpClient http;
    private final String issuer;
    private final String secretKey;

    public SupabaseAdmin(HttpClient http, String issuer, String secretKey) {
        this.http = Objects.requireNonNull(http, "http");
        this.issuer = withoutTrailingSlash(Objects.requireNonNull(issuer, "issuer"));
        this.secretKey = Objects.requireNonNull(secretKey, "secretKey");
    }

    @Override
    public boolean exists(Identity identity) {
        int status = send(request(identity).GET().build());
        return switch (status) {
            case 200 -> true;
            case 404 -> false;
            default -> throw unexpected("Nutzer prüfen", status);
        };
    }

    @Override
    public void deleteUser(Identity identity) {
        int status = send(request(identity)
                .header("Content-Type", "application/json")
                .method("DELETE", HttpRequest.BodyPublishers.ofString(HARD_DELETE))
                .build());
        // 404: schon gelöscht. Die Löschung ist damit erledigt, nicht gescheitert.
        if (status != 200 && status != 204 && status != 404) {
            throw unexpected("Nutzer löschen", status);
        }
    }

    private HttpRequest.Builder request(Identity identity) {
        if (!issuer.equals(withoutTrailingSlash(identity.provider()))) {
            throw new IllegalStateException("Die Identität stammt nicht von diesem Anmeldedienst");
        }
        UUID userId = UUID.fromString(identity.subject());
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(issuer + "/admin/users/" + userId))
                .timeout(TIMEOUT)
                .header("apikey", secretKey);
        if (secretKey.startsWith("eyJ")) {
            builder.header("Authorization", "Bearer " + secretKey);
        }
        return builder;
    }

    private int send(HttpRequest request) {
        try {
            return http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        } catch (IOException error) {
            throw new ServiceUnavailableException("Anmeldedienst nicht erreichbar", error);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new ServiceUnavailableException("Anfrage an den Anmeldedienst unterbrochen", error);
        }
    }

    private static ServiceUnavailableException unexpected(String action, int status) {
        return new ServiceUnavailableException("Anmeldedienst: " + action + " ergab Status " + status);
    }

    private static String withoutTrailingSlash(String value) {
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }
}
