package app.shinka.api.account;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.web.ServiceUnavailableException;
import app.shinka.domain.account.Identity;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Der Adapter für Supabase Auth gegen einen nachgebildeten Admin-Endpunkt über echtes HTTP. */
class SupabaseAdminTest {

    private static final String SECRET = "sb_secret_beispiel";

    private HttpServer server;
    private boolean running;
    private String issuer;
    private final AtomicInteger status = new AtomicInteger(200);
    private final List<String> requests = new CopyOnWriteArrayList<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/auth/v1/admin/users/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            requests.add(exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath()
                    + " apikey=" + exchange.getRequestHeaders().getFirst("apikey")
                    + " authorization=" + exchange.getRequestHeaders().getFirst("Authorization")
                    + " body=" + body);
            exchange.sendResponseHeaders(status.get(), -1);
            exchange.close();
        });
        server.start();
        running = true;
        issuer = "http://127.0.0.1:" + server.getAddress().getPort() + "/auth/v1";
    }

    @AfterEach
    void stop() {
        if (running) {
            server.stop(0);
            running = false;
        }
    }

    private SupabaseAdmin admin(String key) {
        return new SupabaseAdmin(HttpClient.newHttpClient(), issuer, key);
    }

    @Test
    void fragtMitDemSecretKeyNurImApikeyHeader() {
        UUID user = UUID.randomUUID();
        assertTrue(admin(SECRET).exists(new Identity(issuer, user.toString())));
        assertEquals("GET /auth/v1/admin/users/" + user + " apikey=" + SECRET + " authorization=null body=",
                requests.getFirst());
        status.set(404);
        assertFalse(admin(SECRET).exists(new Identity(issuer, user.toString())), "404 heißt: gelöscht");
    }

    @Test
    void schicktEinenAltenServiceRoleSchluesselZusaetzlichAlsBearer() {
        String legacy = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.c2lnbmF0dXI";
        admin(legacy).exists(new Identity(issuer, UUID.randomUUID().toString()));
        assertTrue(requests.getFirst().contains("authorization=Bearer " + legacy));
    }

    @Test
    void loeschtHartUndNimmtEinSchonGeloeschtesKontoHin() {
        UUID user = UUID.randomUUID();
        admin(SECRET).deleteUser(new Identity(issuer, user.toString()));
        assertTrue(requests.getFirst().startsWith("DELETE /auth/v1/admin/users/" + user));
        assertTrue(requests.getFirst().endsWith("body={\"should_soft_delete\":false}"));
        status.set(404);
        assertDoesNotThrow(() -> admin(SECRET).deleteUser(new Identity(issuer, user.toString())));
    }

    @Test
    void meldetFehlerOhneSchluesselUndOhneInhalt() {
        status.set(401);
        ServiceUnavailableException failure = assertThrows(ServiceUnavailableException.class,
                () -> admin(SECRET).deleteUser(new Identity(issuer, UUID.randomUUID().toString())));
        assertFalse(failure.getMessage().contains(SECRET));
        assertTrue(failure.getMessage().contains("401"));
        stop();
        assertThrows(ServiceUnavailableException.class,
                () -> admin(SECRET).exists(new Identity(issuer, UUID.randomUUID().toString())));
    }

    @Test
    void lehntIdentitaetenAndererDiensteUndUngueltigeKennungenAb() {
        assertThrows(IllegalStateException.class,
                () -> admin(SECRET).exists(new Identity("https://anderer.test.invalid/auth/v1", UUID.randomUUID().toString())));
        assertThrows(IllegalArgumentException.class, () -> admin(SECRET).deleteUser(new Identity(issuer, "../../settings")));
        assertTrue(requests.isEmpty(), "Kein Aufruf ging hinaus");
    }
}
