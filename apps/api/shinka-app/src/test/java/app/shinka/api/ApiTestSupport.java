package app.shinka.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.fail;

import app.shinka.api.web.ServiceUnavailableException;
import app.shinka.domain.account.Identity;
import app.shinka.domain.account.IdentityProviderAdmin;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.JWSSigner;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeAll;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

/**
 * Grundlage der HTTP-Tests: die ganze Anwendung mit echtem Webserver, echter Prüfung der Tokens und
 * PostgreSQL. Tokens des Anmeldedienstes signiert ein Testschlüssel (ES256 wie bei Supabase), dessen
 * JWKS ein kleiner HTTP-Server bereitstellt; die API holt es wie im Betrieb. Nur der Anmeldedienst
 * selbst ist nachgebildet ({@link FakeIdentityProvider}). Alle Testklassen teilen einen Kontext.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(ApiTestSupport.TestProviders.class)
public abstract class ApiTestSupport {

    protected static final String ISSUER = "https://auth.test.invalid/auth/v1";
    protected static final String SYNC_AUDIENCE = "https://powersync.test.invalid";
    protected static final String SYNC_ISSUER = "https://api.test.invalid";
    /** Herkunft der Web-App, die die API im Browser aufrufen darf (ADR 0018). */
    protected static final String WEB_ORIGIN = "https://app.test.invalid";
    protected static final ECKey AUTH_KEY = generateKey("auth-test");
    protected static final ECKey SYNC_KEY = generateKey("sync-test");
    protected static final FakeIdentityProvider PROVIDER = new FakeIdentityProvider();
    protected static final JsonMapper JSON = JsonMapper.builder().build();
    private static final HttpServer AUTH_JWKS = jwksServer(AUTH_KEY);
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    @Value("${local.server.port}")
    private int port;

    @Autowired
    protected DataSource dataSource;

    @BeforeAll
    static void requireDatabase() {
        if (IntegrationDatabase.get().isEmpty() && IntegrationDatabase.inCi()) {
            fail("In der CI muss SHINKA_TEST_JDBC_URL gesetzt sein; die HTTP-Tests dürfen dort nicht ausfallen");
        }
        Assumptions.assumeTrue(IntegrationDatabase.get().isPresent(), "Keine Testdatenbank (SHINKA_TEST_JDBC_URL)");
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        IntegrationDatabase database = IntegrationDatabase.get().orElseThrow();
        registry.add("spring.datasource.url", database::jdbcUrl);
        registry.add("spring.datasource.username", database::user);
        registry.add("spring.datasource.password", database::password);
        registry.add("shinka.auth.jwks-uri", () -> "http://127.0.0.1:" + AUTH_JWKS.getAddress().getPort() + "/jwks.json");
        registry.add("shinka.auth.issuer", () -> ISSUER);
        registry.add("shinka.supabase.secret-key", () -> "sb_secret_nur_fuer_tests");
        registry.add("shinka.sync.audience", () -> SYNC_AUDIENCE);
        registry.add("shinka.sync.issuer", () -> SYNC_ISSUER);
        registry.add("shinka.sync.signing-key", SYNC_KEY::toJSONString);
        registry.add("shinka.maintenance.cron", () -> "-");
        registry.add("shinka.web.allowed-origins", () -> WEB_ORIGIN);
    }

    /** Ersetzt nur den Anmeldedienst; alles andere ist die echte Anwendung. */
    @TestConfiguration(proxyBeanMethods = false)
    static class TestProviders {

        @Bean
        @Primary
        IdentityProviderAdmin testIdentityProvider() {
            return PROVIDER;
        }
    }

    /**
     * Anmeldedienst im Speicher: Er kennt jede Identität, bis sie gelöscht ist, und kann ausfallen wie der
     * echte Adapter ({@link ServiceUnavailableException}). Ein Test, der ihn ausfallen lässt, schaltet ihn
     * im {@code finally} wieder ein.
     */
    protected static final class FakeIdentityProvider implements IdentityProviderAdmin {

        private final Set<Identity> deleted = ConcurrentHashMap.newKeySet();
        private final Map<Identity, AtomicInteger> deleteCalls = new ConcurrentHashMap<>();
        private volatile boolean unavailable;

        @Override
        public boolean exists(Identity identity) {
            failIfUnavailable();
            return !deleted.contains(identity);
        }

        @Override
        public void deleteUser(Identity identity) {
            deleteCalls.computeIfAbsent(identity, key -> new AtomicInteger()).incrementAndGet();
            failIfUnavailable();
            deleted.add(identity);
        }

        public boolean wasDeleted(String subject) {
            return deleted.contains(new Identity(ISSUER, subject));
        }

        /** Alle Löschaufrufe für diese Identität, auch gescheiterte. */
        public int deleteCalls(String subject) {
            AtomicInteger calls = deleteCalls.get(new Identity(ISSUER, subject));
            return calls == null ? 0 : calls.get();
        }

        public void unavailable(boolean value) {
            unavailable = value;
        }

        private void failIfUnavailable() {
            if (unavailable) {
                throw new ServiceUnavailableException("Anmeldedienst nicht erreichbar");
            }
        }
    }

    // ---- Tokens des Anmeldedienstes ----

    /** Ein gültiges Token wie von Supabase Auth: ES256, iss, aud "authenticated", eine Stunde gültig. */
    protected static String token(String subject) {
        return token(AUTH_KEY, claims -> claims.subject(subject));
    }

    protected static String token(ECKey key, Consumer<JWTClaimsSet.Builder> customize) {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                .issuer(ISSUER)
                .audience("authenticated")
                .subject(UUID.randomUUID().toString())
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(Duration.ofHours(1))))
                .claim("role", "authenticated");
        customize.accept(claims);
        return sign(signer(key), JWSAlgorithm.ES256, key.getKeyID(), claims.build());
    }

    protected static JWSSigner signer(ECKey key) {
        try {
            return new ECDSASigner(key);
        } catch (JOSEException error) {
            throw new IllegalStateException(error);
        }
    }

    protected static String sign(JWSSigner signer, JWSAlgorithm algorithm, String keyId, JWTClaimsSet claims) {
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(algorithm).keyID(keyId).type(JOSEObjectType.JWT).build(), claims);
        try {
            jwt.sign(signer);
        } catch (JOSEException error) {
            throw new IllegalStateException(error);
        }
        return jwt.serialize();
    }

    /** Neue Anmeldung mit zufälliger Kennung, wie ein neuer Nutzer bei Supabase. */
    protected static String newSubject() {
        return UUID.randomUUID().toString();
    }

    protected static ECKey generateKey(String keyId) {
        try {
            return new ECKeyGenerator(Curve.P_256).keyID(keyId).generate();
        } catch (JOSEException error) {
            throw new IllegalStateException(error);
        }
    }

    private static HttpServer jwksServer(ECKey key) {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            byte[] body = new JWKSet(key.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
            server.createContext("/jwks.json", exchange -> {
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, body.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(body);
                }
            });
            server.start();
            return server;
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    // ---- HTTP ----

    protected record Response(int status, String body, HttpResponse<String> raw) {

        @SuppressWarnings("unchecked")
        public Map<String, Object> json() {
            return JSON.readValue(body, Map.class);
        }

        @SuppressWarnings("unchecked")
        public List<Object> jsonList() {
            return JSON.readValue(body, List.class);
        }

        public String header(String name) {
            return raw.headers().firstValue(name).orElse(null);
        }

        public Response expect(int expected) {
            assertEquals(expected, status, () -> "Status für " + raw.request().method() + " " + raw.request().uri()
                    + ", Antwort: " + body);
            return this;
        }
    }

    /** Adresse des laufenden Servers für Tests, die Anfragen selbst bauen. */
    protected String baseUrl() {
        return "http://127.0.0.1:" + port;
    }

    protected Response get(String path, String token) {
        return send(request(path, token).GET());
    }

    protected Response post(String path, String token, String body) {
        return send(request(path, token).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)));
    }

    protected Response delete(String path, String token) {
        return send(request(path, token).DELETE());
    }

    private HttpRequest.Builder request(String path, String token) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(30));
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        return builder;
    }

    private static Response send(HttpRequest.Builder builder) {
        try {
            HttpResponse<String> response = HTTP.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            return new Response(response.statusCode(), response.body(), response);
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(error);
        }
    }

    protected static String json(Object value) {
        return JSON.writeValueAsString(value);
    }

    // ---- Abläufe, die viele Tests brauchen ----

    /** Meldet an und liefert die eigene Nutzer-ID. */
    protected UUID signIn(String token) {
        Map<String, Object> account = post("/v1/account", token, "").expect(200).json();
        return UUID.fromString((String) account.get("userId"));
    }

    /** Holt ein Sync-Token; registriert dabei das Gerät. */
    protected Response syncToken(String token, UUID deviceId, int pendingUploads) {
        return post("/v1/sync/token", token, json(Map.of("deviceId", deviceId.toString(), "pendingUploads", pendingUploads)));
    }

    protected Response upload(String path, String token, UUID deviceId, List<Map<String, Object>> operations) {
        return post(path, token, json(Map.of("deviceId", deviceId.toString(), "operations", operations)));
    }

    /** PUT einer allgemeinen Quest mit einem Stempel des Geräts für alle Felder. */
    protected static Map<String, Object> putQuest(UUID questId, String title, UUID deviceId) {
        return putQuest(questId, title, Map.of("v", 1), deviceId);
    }

    protected static Map<String, Object> putQuest(UUID questId, String title, Map<String, Object> payload, UUID deviceId) {
        return Map.of("op", "PUT", "table", "quests", "id", questId.toString(), "data", Map.of(
                "title", title, "lens", "general", "payload", payload,
                "field_versions", Map.of("*", stamp(Instant.now(), deviceId))));
    }

    protected static Map<String, Object> deleteQuest(UUID questId) {
        return Map.of("op", "DELETE", "table", "quests", "id", questId.toString());
    }

    /** Status der Ergebnisse einer Upload-Antwort, in Reihenfolge der Operationen. */
    @SuppressWarnings("unchecked")
    protected static List<String> statuses(Response response) {
        Map<String, Object> body = response.json();
        ContractCheck.assertConforms(body, "UploadResponse");
        return ((List<Map<String, Object>>) body.get("results")).stream().map(result -> (String) result.get("status")).toList();
    }

    protected static String stamp(Instant at, UUID deviceId) {
        return String.format("%015d-%05d-%s", at.toEpochMilli(), 0, deviceId);
    }

    protected static UUID newUuidV7() {
        return app.shinka.domain.sync.Ids.newUuidV7(System.currentTimeMillis(), new java.security.SecureRandom());
    }

    // ---- Datenbank ----

    protected long count(String sql, Object... parameters) {
        try (Connection connection = dataSource.getConnection(); PreparedStatement statement = prepare(connection, sql, parameters);
                ResultSet rows = statement.executeQuery()) {
            rows.next();
            return rows.getLong(1);
        } catch (SQLException error) {
            throw new IllegalStateException("Abfrage fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
        }
    }

    protected String text(String sql, Object... parameters) {
        List<String> values = strings(sql, parameters);
        return values.isEmpty() ? null : values.getFirst();
    }

    protected List<String> strings(String sql, Object... parameters) {
        try (Connection connection = dataSource.getConnection(); PreparedStatement statement = prepare(connection, sql, parameters);
                ResultSet rows = statement.executeQuery()) {
            List<String> values = new java.util.ArrayList<>();
            while (rows.next()) {
                values.add(rows.getString(1));
            }
            return values;
        } catch (SQLException error) {
            throw new IllegalStateException("Abfrage fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
        }
    }

    /** Keine Zeile des Kontos mehr, weder in {@code users} noch in einer Tabelle mit {@code user_id}. */
    protected void assertAllDataGone(UUID userId) {
        for (String table : userTables()) {
            assertEquals(0, count("SELECT count(*) FROM " + table + " WHERE user_id = ?", userId), table);
        }
        assertEquals(0, count("SELECT count(*) FROM users WHERE id = ?", userId));
    }

    /** Alle Tabellen mit Nutzerdaten: Export und Löschung müssen jede davon erfassen. */
    protected List<String> userTables() {
        return strings("SELECT table_name FROM information_schema.columns "
                + "WHERE table_schema = current_schema() AND column_name = 'user_id' ORDER BY table_name");
    }

    protected void execute(String sql, Object... parameters) {
        try (Connection connection = dataSource.getConnection(); PreparedStatement statement = prepare(connection, sql, parameters)) {
            statement.execute();
        } catch (SQLException error) {
            throw new IllegalStateException("Anweisung fehlgeschlagen (SQLState " + error.getSQLState() + ")", error);
        }
    }

    private static PreparedStatement prepare(Connection connection, String sql, Object... parameters) throws SQLException {
        PreparedStatement statement = connection.prepareStatement(sql);
        for (int index = 0; index < parameters.length; index++) {
            statement.setObject(index + 1, parameters[index]);
        }
        return statement;
    }
}
