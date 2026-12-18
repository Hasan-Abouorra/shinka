package app.shinka.api.account;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Zugang zur Admin-API von Supabase Auth (ADR 0017): ein Secret Key ({@code sb_secret_…}) oder der
 * alte service_role-Schlüssel. Er steht nur in der Umgebung, nie in Dateien oder Logs.
 */
@ConfigurationProperties("shinka.supabase")
public record SupabaseProperties(String secretKey) {

    public SupabaseProperties {
        if (secretKey == null || secretKey.isBlank()) {
            throw new IllegalArgumentException("shinka.supabase.secret-key fehlt");
        }
        secretKey = secretKey.strip();
    }

    @Override
    public String toString() {
        return "SupabaseProperties[secretKey=…]";
    }
}
