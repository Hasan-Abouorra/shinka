package app.shinka.domain.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Geräteverwaltung und Sync-Tokens (Roadmap-Schritt 2, ADR 0015, ADR 0017). */
class DevicesAndTokensTest {

    private static final Instant NOW = Instant.parse("2026-12-08T17:00:00Z");

    private final UUID user = UploadProcessorTest.uuidV7();
    private final UUID otherUser = UploadProcessorTest.uuidV7();
    private final UUID phone = UploadProcessorTest.uuidV7();
    private final UUID laptop = UploadProcessorTest.uuidV7();
    private final List<SyncTokens.Claims> signed = new ArrayList<>();
    private InMemoryStores stores;
    private SyncTokens tokens;

    @BeforeEach
    void setUp() {
        stores = new InMemoryStores();
        tokens = new SyncTokens(stores, stores, claims -> {
            signed.add(claims);
            return "signiert";
        }, Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofMinutes(60));
    }

    @Test
    void stelltTokensMitServerzeitAusUndMeldetDasGeraet() {
        SyncTokens.SyncToken token = tokens.issue(user, phone, 0);
        assertEquals("signiert", token.token());
        assertEquals(NOW, token.serverTime());
        assertEquals(NOW.plus(Duration.ofMinutes(60)), token.expiresAt());
        assertEquals(new SyncTokens.Claims(user, phone, NOW, NOW.plus(Duration.ofMinutes(60))), signed.getFirst());
        assertEquals(1, stores.list(user).size());
    }

    @Test
    void verweigertTokensFuerGesperrteKontenUndAbgemeldeteGeraete() {
        tokens.issue(user, phone, 0);
        stores.revoke(user, phone, DeviceRegistry.RevokeReason.INACTIVE);
        assertThrows(DeviceRevokedException.class, () -> tokens.issue(user, phone, 0));
        stores.lockedAccounts.add(user);
        assertThrows(AccountLockedException.class, () -> tokens.issue(user, laptop, 0));
        assertEquals(1, signed.size(), "Nach der Sperre wird nichts mehr signiert");
    }

    @Test
    void begrenztDieLebensdauerAufSechzigMinuten() {
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        assertThrows(IllegalArgumentException.class,
                () -> new SyncTokens(stores, stores, claims -> "x", clock, Duration.ofMinutes(61)));
        assertThrows(IllegalArgumentException.class, () -> tokens.issue(user, phone, -1));
    }

    @Test
    void zeigtJedemKontoNurSeineGeraeteMitAblauf() {
        tokens.issue(user, phone, 0);
        tokens.issue(otherUser, laptop, 0);
        List<Devices.DeviceStatus> mine = new Devices(stores).list(user);
        assertEquals(1, mine.size());
        assertEquals(phone, mine.getFirst().deviceId());
        assertEquals(Devices.State.ACTIVE, mine.getFirst().state());
        assertEquals(NOW.plus(Duration.ofDays(180)), mine.getFirst().expiresAt());
    }

    @Test
    void zeigtGewarnteUndAbgemeldeteGeraete() {
        DeviceRegistry.DeviceRecord warned = new DeviceRegistry.DeviceRecord(phone, NOW.minus(Duration.ofDays(400)),
                NOW.minus(Duration.ofDays(160)), NOW.minus(Duration.ofDays(10)), null, null);
        Devices.DeviceStatus expiring = Devices.status(warned);
        assertEquals(Devices.State.EXPIRING, expiring.state());
        assertEquals(NOW.plus(Duration.ofDays(20)), expiring.expiresAt());

        DeviceRegistry.DeviceRecord revoked = new DeviceRegistry.DeviceRecord(laptop, NOW, NOW, null, NOW,
                DeviceRegistry.RevokeReason.REMOVED);
        assertEquals(Devices.State.REVOKED, Devices.status(revoked).state());
        assertNull(Devices.status(revoked).expiresAt());
    }

    @Test
    void entferntNurEigeneGeraete() {
        tokens.issue(user, phone, 0);
        Devices devices = new Devices(stores);
        assertFalse(devices.remove(otherUser, phone), "Ein fremdes Konto kann das Telefon nicht abmelden");
        assertFalse(stores.isRevoked(user, phone));
        assertTrue(devices.remove(user, phone));
        assertTrue(devices.remove(user, phone), "Wiederholt ist es kein Fehler");
        assertTrue(stores.isRevoked(user, phone));
    }
}
