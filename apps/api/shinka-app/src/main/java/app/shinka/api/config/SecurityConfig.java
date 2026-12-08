package app.shinka.api.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Jede Anfrage außer dem Health-Check braucht ein Token des Anmeldedienstes,
 * geprüft über dessen JWKS (E2). Die API hält keine Sitzungen.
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
                        .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(resourceServer -> resourceServer.jwt(Customizer.withDefaults()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable);
        return http.build();
    }
}
