package app.shinka.domain.sync;

/** Signiert Sync-Tokens für PowerSync; die Schlüssel kennt nur der Adapter (ADR 0002). */
@FunctionalInterface
public interface TokenSigner {

    String sign(SyncTokens.Claims claims);
}
