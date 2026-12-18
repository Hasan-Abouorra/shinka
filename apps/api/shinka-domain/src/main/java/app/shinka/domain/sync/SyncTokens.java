package app.shinka.domain.sync;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Stellt Sync-Tokens für PowerSync aus (ADR 0002, E13). Nur ein aktives Konto mit einem nicht
 * abgemeldeten Gerät bekommt eines; jeder Abruf meldet den Kontakt des Geräts mit Serverzeit.
 * Die Antwort enthält die Serverzeit, damit die App ihre Uhr für Stempel abgleicht (E9).
 */
public final class SyncTokens {

    public static final Duration MAX_LIFETIME = Duration.ofMinutes(60);

    private final AccountGate accounts;
    private final DeviceRegistry devices;
    private final TokenSigner signer;
    private final Clock clock;
    private final Duration lifetime;

    public SyncTokens(AccountGate accounts, DeviceRegistry devices, TokenSigner signer, Clock clock, Duration lifetime) {
        this.accounts = Objects.requireNonNull(accounts, "accounts");
        this.devices = Objects.requireNonNull(devices, "devices");
        this.signer = Objects.requireNonNull(signer, "signer");
        this.clock = Objects.requireNonNull(clock, "clock");
        if (lifetime.isNegative() || lifetime.isZero() || lifetime.compareTo(MAX_LIFETIME) > 0) {
            throw new IllegalArgumentException("Sync-Tokens gelten zwischen einer Sekunde und 60 Minuten");
        }
        this.lifetime = lifetime;
    }

    /** Inhalt des Tokens: wem es gehört, für welches Gerät, wie lange. */
    public record Claims(UUID userId, UUID deviceId, Instant issuedAt, Instant expiresAt) {
    }

    public record SyncToken(String token, Instant expiresAt, Instant serverTime) {
    }

    public SyncToken issue(UUID userId, UUID deviceId, int pendingUploads) {
        Objects.requireNonNull(userId, "userId");
        Objects.requireNonNull(deviceId, "deviceId");
        if (pendingUploads < 0) {
            throw new IllegalArgumentException("Wartende Uploads können nicht negativ sein");
        }
        if (!accounts.isActive(userId)) {
            throw new AccountLockedException();
        }
        if (!devices.touch(userId, deviceId, pendingUploads)) {
            throw new DeviceRevokedException(deviceId);
        }
        Instant now = clock.instant();
        Instant expiresAt = now.plus(lifetime);
        return new SyncToken(signer.sign(new Claims(userId, deviceId, now, expiresAt)), expiresAt, now);
    }
}
