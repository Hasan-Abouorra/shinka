package app.shinka.api.sync;

import app.shinka.domain.sync.SyncTokens;
import app.shinka.domain.sync.TokenSigner;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.JWSSigner;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.text.ParseException;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Signiert Sync-Tokens mit ES256 und veröffentlicht die öffentlichen Schlüssel als JWKS (ADR 0002).
 * PowerSync verlangt eine {@code kid}, die Zielgruppe der Instanz und höchstens 24 Stunden zwischen
 * {@code iat} und {@code exp}; die Domäne begrenzt auf 60 Minuten. Das Token nennt im {@code sub} die
 * eigene Nutzer-ID, nie die Kennung des Anmeldedienstes.
 */
public final class SyncTokenSigner implements TokenSigner {

    private final ECKey key;
    private final JWSSigner signer;
    private final String issuer;
    private final String audience;
    private final String publicJwks;

    SyncTokenSigner(ECKey privateKey, List<JWK> additionalPublicKeys, String issuer, String audience) {
        Objects.requireNonNull(privateKey, "privateKey");
        if (!privateKey.isPrivate()) {
            throw new IllegalArgumentException("Der Signaturschlüssel braucht seinen privaten Teil");
        }
        if (!Curve.P_256.equals(privateKey.getCurve())) {
            throw new IllegalArgumentException("Sync-Tokens nutzen ES256 mit der Kurve P-256");
        }
        if (privateKey.getKeyID() == null || privateKey.getKeyID().isBlank()) {
            throw new IllegalArgumentException("Der Signaturschlüssel braucht eine kid");
        }
        this.key = new ECKey.Builder(privateKey).algorithm(JWSAlgorithm.ES256).keyUse(KeyUse.SIGNATURE).build();
        this.issuer = Objects.requireNonNull(issuer, "issuer");
        this.audience = Objects.requireNonNull(audience, "audience");
        try {
            this.signer = new ECDSASigner(key);
        } catch (JOSEException error) {
            throw new IllegalArgumentException("Der Signaturschlüssel ist nicht verwendbar", error);
        }
        List<JWK> published = new ArrayList<>();
        published.add(key.toPublicJWK());
        Set<String> keyIds = new HashSet<>(Set.of(key.getKeyID()));
        for (JWK extra : additionalPublicKeys) {
            if (extra.getKeyID() == null || !keyIds.add(extra.getKeyID())) {
                throw new IllegalArgumentException("Jeder veröffentlichte Schlüssel braucht eine eigene kid");
            }
            published.add(extra.toPublicJWK());
        }
        this.publicJwks = new JWKSet(published).toString();
    }

    /** Aus der Konfiguration; der private Schlüssel ist ein JWK, weitere öffentliche ein JWK Set. */
    public static SyncTokenSigner fromProperties(SyncProperties properties) {
        try {
            ECKey privateKey = ECKey.parse(properties.signingKey());
            List<JWK> additional = properties.additionalPublicKeys().isEmpty()
                    ? List.of() : JWKSet.parse(properties.additionalPublicKeys()).getKeys();
            return new SyncTokenSigner(privateKey, additional, properties.issuer(), properties.audience());
        } catch (ParseException error) {
            throw new IllegalArgumentException("Schlüssel für Sync-Tokens nicht lesbar (shinka.sync.*)");
        }
    }

    @Override
    public String sign(SyncTokens.Claims claims) {
        JWTClaimsSet content = new JWTClaimsSet.Builder()
                .issuer(issuer)
                .audience(audience)
                .subject(claims.userId().toString())
                .issueTime(Date.from(claims.issuedAt()))
                .expirationTime(Date.from(claims.expiresAt()))
                .build();
        JWSHeader header = new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(key.getKeyID()).type(JOSEObjectType.JWT).build();
        SignedJWT token = new SignedJWT(header, content);
        try {
            token.sign(signer);
        } catch (JOSEException error) {
            throw new IllegalStateException("Sync-Token ließ sich nicht signieren", error);
        }
        return token.serialize();
    }

    /** Öffentliche Schlüssel als JWK Set; nie ein privater Teil. */
    public String publicJwks() {
        return publicJwks;
    }
}
