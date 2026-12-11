package app.shinka.api.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.domain.sync.SyncTokens;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.text.ParseException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Sync-Tokens nach den Anforderungen von PowerSync (ADR 0002), ohne Spring. */
class SyncTokenSignerTest {

    private static ECKey key(String keyId) throws JOSEException {
        return new ECKeyGenerator(Curve.P_256).keyID(keyId).generate();
    }

    @Test
    void signiertMitEs256UndDerKidUndNenntNurDieEigeneNutzerId() throws Exception {
        ECKey key = key("k1");
        SyncTokenSigner signer = new SyncTokenSigner(key, List.of(), "https://api.test", "https://powersync.test");
        UUID userId = UUID.randomUUID();
        Instant issuedAt = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        String token = signer.sign(new SyncTokens.Claims(userId, UUID.randomUUID(), issuedAt, issuedAt.plus(Duration.ofMinutes(15))));

        SignedJWT jwt = SignedJWT.parse(token);
        assertEquals(JWSAlgorithm.ES256, jwt.getHeader().getAlgorithm());
        assertEquals("k1", jwt.getHeader().getKeyID());
        assertTrue(jwt.verify(new ECDSAVerifier(key.toPublicJWK())));
        JWTClaimsSet claims = jwt.getJWTClaimsSet();
        assertEquals(userId.toString(), claims.getSubject());
        assertEquals(List.of("https://powersync.test"), claims.getAudience());
        assertEquals("https://api.test", claims.getIssuer());
        assertEquals(issuedAt, claims.getIssueTime().toInstant());
        assertEquals(issuedAt.plus(Duration.ofMinutes(15)), claims.getExpirationTime().toInstant());
        assertEquals(java.util.Set.of("iss", "aud", "sub", "iat", "exp"), claims.getClaims().keySet(),
                "Keine weiteren Angaben, etwa zur Identität beim Anmeldedienst");
    }

    @Test
    void veroeffentlichtNurOeffentlicheSchluesselAuchBeimWechsel() throws Exception {
        ECKey current = key("neu");
        ECKey previous = key("alt");
        SyncTokenSigner signer = new SyncTokenSigner(current, List.of(previous.toPublicJWK()), "https://api.test", "aud");
        JWKSet published = JWKSet.parse(signer.publicJwks());
        assertEquals(List.of("neu", "alt"), published.getKeys().stream().map(JWK::getKeyID).toList());
        for (JWK jwk : published.getKeys()) {
            assertFalse(jwk.isPrivate(), "Kein privater Teil im JWKS");
        }
        assertFalse(signer.publicJwks().contains("\"d\""));
        assertEquals("ES256", published.getKeyByKeyId("neu").getAlgorithm().getName());
    }

    @Test
    void lehntUnpassendeSchluesselAb() throws Exception {
        assertThrows(IllegalArgumentException.class,
                () -> new SyncTokenSigner(key("k").toPublicJWK(), List.of(), "iss", "aud"), "ohne privaten Teil");
        assertThrows(IllegalArgumentException.class,
                () -> new SyncTokenSigner(new ECKeyGenerator(Curve.P_384).keyID("k").generate(), List.of(), "iss", "aud"),
                "falsche Kurve");
        assertThrows(IllegalArgumentException.class,
                () -> new SyncTokenSigner(new ECKeyGenerator(Curve.P_256).generate(), List.of(), "iss", "aud"), "ohne kid");
        assertThrows(IllegalArgumentException.class,
                () -> new SyncTokenSigner(key("doppelt"), List.of(key("doppelt").toPublicJWK()), "iss", "aud"),
                "doppelte kid");
        assertThrows(IllegalArgumentException.class, () -> SyncTokenSigner.fromProperties(new SyncProperties("aud", "iss",
                new RSAKeyGenerator(2048).keyID("rsa").generate().toJSONString(), "", Duration.ofMinutes(15))), "RSA statt EC");
        assertThrows(IllegalArgumentException.class, () -> SyncTokenSigner.fromProperties(new SyncProperties("aud", "iss",
                "kein json", "", Duration.ofMinutes(15))));
    }

    @Test
    void liestSchluesselAusDerKonfiguration() throws JOSEException, ParseException {
        ECKey current = key("k");
        ECKey previous = key("vorher");
        SyncTokenSigner signer = SyncTokenSigner.fromProperties(new SyncProperties("aud", "iss", current.toJSONString(),
                new JWKSet(previous.toPublicJWK()).toString(), Duration.ofMinutes(15)));
        assertEquals(2, JWKSet.parse(signer.publicJwks()).getKeys().size());
    }
}
