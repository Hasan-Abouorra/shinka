package app.shinka.api.sync;

import java.util.Objects;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Öffentliche Schlüssel der Sync-Tokens für PowerSync (ADR 0002). Ohne Anmeldung erreichbar; enthält
 * nie einen privaten Teil.
 */
@RestController
public class JwksController {

    private final SyncTokenSigner signer;

    public JwksController(SyncTokenSigner signer) {
        this.signer = Objects.requireNonNull(signer, "signer");
    }

    @GetMapping(value = "/.well-known/jwks.json", produces = MediaType.APPLICATION_JSON_VALUE)
    public String jwks() {
        return signer.publicJwks();
    }
}
