package app.shinka.api.config;

import java.util.Collection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Jede Anfrage außer dem Health-Check und den öffentlichen Schlüsseln der Sync-Tokens braucht ein
 * Token des Anmeldedienstes, geprüft über dessen JWKS (E2). Die API hält keine Sitzungen.
 *
 * <p>Die Standard-Header von Spring Security bleiben bewusst eingeschaltet, darunter
 * {@code Cache-Control: no-cache, no-store}: Antworten mit Nutzerdaten landen so in keinem
 * Browser- oder Proxy-Cache (E10, ADR 0012). Wer {@code headers()} ändert, prüft das erneut.
 */
@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .authorizeHttpRequests(requests -> requests
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/.well-known/jwks.json").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(resourceServer -> resourceServer.jwt(Customizer.withDefaults()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable);
        return http.build();
    }

    /**
     * Prüft Signatur, Ablauf, Aussteller ({@code iss}), Zielgruppe ({@code aud}) und Kennung ({@code sub}).
     * Eigener Decoder statt der Spring-Boot-Voreinstellung: Die kennt nur RS256, Supabase signiert neue
     * Projekte aber mit ES256. Die Schlüssel holt der Decoder erst mit dem ersten Token, nicht beim Start.
     */
    @Bean
    JwtDecoder jwtDecoder(AuthProperties auth) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(auth.jwksUri())
                .jwsAlgorithms(allowed -> auth.algorithms().forEach(name -> allowed.add(SignatureAlgorithm.from(name))))
                .build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithValidators(
                new JwtIssuerValidator(auth.issuer()),
                new JwtClaimValidator<Collection<String>>(JwtClaimNames.AUD,
                        audiences -> audiences != null && audiences.contains(auth.audience())),
                new JwtClaimValidator<String>(JwtClaimNames.SUB,
                        subject -> subject != null && !subject.isBlank() && subject.length() <= 255)));
        return decoder;
    }
}
