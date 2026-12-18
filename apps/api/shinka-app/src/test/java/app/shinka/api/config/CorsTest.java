package app.shinka.api.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.ApiTestSupport;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;

/**
 * Die Web-App ruft die API aus dem Browser von einer eigenen Herkunft auf (ADR 0018). Erlaubt ist
 * nur die eingetragene Herkunft, nur mit Bearer-Token und ohne Cookies; die Prüfung des Tokens
 * bleibt davon unberührt.
 */
class CorsTest extends ApiTestSupport {

    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @Test
    void erlaubtDieEingetrageneHerkunftOhneCookies() throws Exception {
        HttpResponse<String> response = preflight(WEB_ORIGIN);
        assertEquals(200, response.statusCode());
        assertEquals(WEB_ORIGIN, response.headers().firstValue("Access-Control-Allow-Origin").orElse(null));
        assertTrue(response.headers().firstValue("Access-Control-Allow-Headers").orElse("").toLowerCase().contains("authorization"));
        assertTrue(response.headers().firstValue("Access-Control-Allow-Credentials").isEmpty(), "Keine Cookies");
    }

    @Test
    void lehntFremdeHerkuenfteAb() throws Exception {
        HttpResponse<String> response = preflight("https://fremd.example.org");
        assertEquals(403, response.statusCode());
        assertTrue(response.headers().firstValue("Access-Control-Allow-Origin").isEmpty());
    }

    @Test
    void verlangtAuchVonDerErlaubtenHerkunftEinGueltigesToken() throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl() + "/v1/account"))
                .header("Origin", WEB_ORIGIN)
                .POST(HttpRequest.BodyPublishers.noBody())
                .build();
        HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(401, response.statusCode());
        assertEquals(WEB_ORIGIN, response.headers().firstValue("Access-Control-Allow-Origin").orElse(null));
    }

    private HttpResponse<String> preflight(String origin) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl() + "/v1/sync/upload"))
                .header("Origin", origin)
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "authorization, content-type")
                .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
                .build();
        return HTTP.send(request, HttpResponse.BodyHandlers.ofString());
    }
}
