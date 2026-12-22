package app.shinka.api.account;

import app.shinka.api.config.AuthProperties;
import app.shinka.domain.account.AccountExport;
import app.shinka.domain.account.AccountExportReader;
import app.shinka.domain.account.AccountPurge;
import app.shinka.domain.account.AccountStore;
import app.shinka.domain.account.Accounts;
import app.shinka.domain.account.IdentityProviderAdmin;
import app.shinka.domain.account.VocabularyCsvReader;
import app.shinka.domain.account.VocabularyExport;
import app.shinka.domain.sync.AccountGate;
import app.shinka.domain.sync.DeviceRegistry;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.util.random.RandomGenerator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Konten, Export und Löschung (ADR 0017). */
@Configuration(proxyBeanMethods = false)
public class AccountConfig {

    @Bean
    IdentityProviderAdmin identityProviderAdmin(AuthProperties auth, SupabaseProperties supabase) {
        HttpClient http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        return new SupabaseAdmin(http, auth.issuer(), supabase.secretKey());
    }

    @Bean
    Accounts accounts(AccountStore store, DeviceRegistry devices, IdentityProviderAdmin provider, Clock clock,
            RandomGenerator random) {
        return new Accounts(store, devices, provider, clock, random);
    }

    @Bean
    AccountExport accountExport(AccountGate gate, AccountExportReader reader, Clock clock) {
        return new AccountExport(gate, reader, clock);
    }

    @Bean
    VocabularyExport vocabularyExport(AccountGate gate, VocabularyCsvReader reader) {
        return new VocabularyExport(gate, reader);
    }

    @Bean
    AccountPurge accountPurge(AccountStore store, IdentityProviderAdmin provider, Clock clock) {
        return new AccountPurge(store, provider, clock);
    }
}
