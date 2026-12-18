package app.shinka.api.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.ApiTestSupport;
import app.shinka.api.ContractCheck;
import app.shinka.domain.sync.Ids;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.KeyLengthException;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jwt.JWTClaimsSet;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Prüfung der Tokens des Anmeldedienstes über echtes HTTP (E2, ADR 0002). */
class AuthenticationTest extends ApiTestSupport {

    @Test
    void verlangtUeberallEinTokenAusserFuerDieOeffentlichenSchluessel() {
        assertEquals(401, post("/v1/account", null, "").status());
        assertEquals(401, get("/v1/devices", null).status());
        assertEquals(401, get("/v1/account/export", null).status());
        assertEquals(401, post("/v1/sync/token", null, "{}").status());
        assertEquals(200, get("/.well-known/jwks.json", null).status());
    }

    @Test
    void nimmtTokensMitEs256WieVonSupabaseAn() {
        Map<String, Object> account = post("/v1/account", token(newSubject()), "").expect(200).json();
        ContractCheck.assertConforms(account, "Account");
        assertTrue(Ids.isUuidV7(UUID.fromString((String) account.get("userId"))), "Eigene Nutzer-ID als UUIDv7");
        assertEquals("active", account.get("status"));
    }

    @Test
    void lehntFremdeAusstellerZielgruppenAbgelaufeneTokensUndFehlendeKennungAb() {
        Instant past = Instant.now().minus(Duration.ofMinutes(10));
        List<String> rejected = List.of(
                token(AUTH_KEY, claims -> claims.issuer("https://anderer-dienst.test.invalid/auth/v1")),
                token(AUTH_KEY, claims -> claims.audience("anon")),
                token(AUTH_KEY, claims -> claims.issueTime(Date.from(past.minus(Duration.ofHours(1))))
                        .expirationTime(Date.from(past))),
                token(AUTH_KEY, claims -> claims.subject(null)));
        for (String token : rejected) {
            assertEquals(401, post("/v1/account", token, "").status());
        }
    }

    @Test
    void lehntFremdeSchluesselUndSymmetrischeSignaturenAb() throws KeyLengthException {
        ECKey stranger = generateKey(AUTH_KEY.getKeyID());
        assertEquals(401, post("/v1/account", token(stranger, claims -> claims.subject(newSubject())), "").status(),
                "Gleiche kid, anderer Schlüssel");

        JWTClaimsSet claims = new JWTClaimsSet.Builder().issuer(ISSUER).audience("authenticated").subject(newSubject())
                .issueTime(new Date()).expirationTime(Date.from(Instant.now().plusSeconds(600))).build();
        byte[] secret = "ein-geheimnis-mit-mindestens-32-bytes".getBytes(StandardCharsets.UTF_8);
        String hs256 = sign(new MACSigner(secret), JWSAlgorithm.HS256, AUTH_KEY.getKeyID(), claims);
        assertEquals(401, post("/v1/account", hs256, "").status(), "HS256 ist ausgeschlossen");
    }

    @Test
    void nimmtEigeneSyncTokensNichtAlsAnmeldungAnUndVeroeffentlichtNurOeffentlicheSchluessel() {
        String login = token(newSubject());
        signIn(login);
        String syncToken = (String) syncToken(login, UUID.randomUUID(), 0).expect(200).json().get("token");
        assertEquals(401, post("/v1/account", syncToken, "").status(), "Ein Sync-Token ist keine Anmeldung");

        Response jwks = get("/.well-known/jwks.json", null).expect(200);
        ContractCheck.assertConforms(jwks.json(), "JwkSet");
        assertFalse(jwks.body().contains("\"d\""), "Kein privater Teil im JWKS");
        assertTrue(jwks.body().contains(SYNC_KEY.getKeyID()));
    }
}
