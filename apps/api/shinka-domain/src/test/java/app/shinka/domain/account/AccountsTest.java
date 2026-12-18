package app.shinka.domain.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.domain.sync.AccountLockedException;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.Ids;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Konten, Löschanfrage, endgültige Löschung und Export (ADR 0017). */
class AccountsTest {

    private static final Instant NOW = Instant.parse("2026-12-08T17:00:00Z");
    private static final Identity HASAN = new Identity("https://auth.example/v1", "a1b2c3");
    private static final Identity OTHER = new Identity("https://auth.example/v1", "z9y8x7");

    private final List<String> revoked = new ArrayList<>();
    private final FakeIdentityProvider provider = new FakeIdentityProvider();
    private InMemoryAccounts store;
    private Accounts accounts;
    private Clock clock;

    @BeforeEach
    void setUp() {
        store = new InMemoryAccounts();
        clock = Clock.fixed(NOW, ZoneOffset.UTC);
        accounts = new Accounts(store, revokingDevices(), provider, clock, new Random(1));
    }

    private DeviceRegistry revokingDevices() {
        return new DeviceRegistry() {
            @Override
            public boolean isRevoked(UUID userId, UUID deviceId) {
                return false;
            }

            @Override
            public boolean touch(UUID userId, UUID deviceId, int pendingUploads) {
                return true;
            }

            @Override
            public List<DeviceRecord> list(UUID userId) {
                return List.of();
            }

            @Override
            public boolean revoke(UUID userId, UUID deviceId, RevokeReason reason) {
                return false;
            }

            @Override
            public void revokeAll(UUID userId, RevokeReason reason) {
                revoked.add(userId + ":" + reason);
            }
        };
    }

    @Test
    void legtBeimErstenAnmeldenGenauEinKontoAn() {
        Account first = accounts.signIn(HASAN);
        Account again = accounts.signIn(HASAN);
        assertEquals(first, again);
        assertTrue(Ids.isUuidV7(first.id()));
        assertNotEquals(first.id(), accounts.signIn(OTHER).id());
        assertEquals(2, store.accounts.size());
    }

    @Test
    void bringtMitEinemAltenTokenNachDerLoeschungKeinKontoZurueck() {
        Account account = accounts.signIn(HASAN);
        accounts.requestDeletion(account.id());
        new AccountPurge(store, provider, clock).run(100);
        assertThrows(UnknownIdentityException.class, () -> accounts.signIn(HASAN));
        assertThrows(UnknownIdentityException.class, () -> accounts.requireActive(HASAN));
        assertTrue(store.accounts.isEmpty(), "Es entsteht kein neues Konto");
    }

    @Test
    void legtOhneAntwortDesAnmeldedienstesKeinKontoAnUndLaesstVorhandeneArbeiten() {
        Account known = accounts.signIn(HASAN);
        provider.unavailable = true;
        assertThrows(IllegalStateException.class, () -> accounts.signIn(OTHER));
        assertEquals(1, store.accounts.size());
        assertEquals(known, accounts.requireActive(HASAN), "Bekannte Konten brauchen den Anmeldedienst nicht");
    }

    @Test
    void liefertBeiGleichzeitigerErsterAnmeldungDasVorhandeneKonto() {
        Account winner = store.createWithIdentity(Ids.newUuidV7(NOW.toEpochMilli(), new Random(2)), HASAN);
        Account loser = store.createWithIdentity(Ids.newUuidV7(NOW.toEpochMilli(), new Random(3)), HASAN);
        assertEquals(winner, loser);
        assertEquals(1, store.accounts.size());
    }

    @Test
    void sperrtDasKontoMitDerLoeschanfrageUndMeldetAlleGeraeteAb() {
        Account account = accounts.signIn(HASAN);
        assertEquals(Optional.of(NOW), accounts.requestDeletion(account.id()));
        assertThrows(AccountLockedException.class, () -> accounts.requireActive(HASAN));
        assertEquals(List.of(account.id() + ":ACCOUNT_DELETED"), revoked);

        Accounts later = new Accounts(store, revokingDevices(), provider, Clock.offset(clock, Duration.ofHours(2)),
                new Random(4));
        assertEquals(Optional.of(NOW), later.requestDeletion(account.id()), "Eine Wiederholung behält den ersten Zeitpunkt");
        assertEquals(1, store.accounts.size(), "Bis zur Bereinigung entsteht kein neues Konto");
    }

    @Test
    void legtFuerEineLoeschanfrageKeinKontoAn() {
        assertEquals(Optional.empty(), accounts.requestDeletion(HASAN));
        assertTrue(store.accounts.isEmpty());
        Account account = accounts.signIn(HASAN);
        Accounts.DeletionRequest request = new Accounts.DeletionRequest(account.id(), NOW);
        assertEquals(Optional.of(request), accounts.requestDeletion(HASAN));
        assertEquals(Optional.of(request), accounts.requestDeletion(HASAN), "Eine Wiederholung ändert nichts");
        assertFalse(store.find(account.id()).orElseThrow().active());
    }

    @Test
    void loeschtErstBeimAnmeldedienstDannAlleDatenUndNurEinmal() {
        Account account = accounts.signIn(HASAN);
        accounts.requestDeletion(account.id());
        Account other = accounts.signIn(OTHER);
        AccountPurge purge = new AccountPurge(store, provider, clock);
        assertEquals(new AccountPurge.Result(1, 0), purge.run(100));
        assertEquals(List.of(HASAN), provider.deleted);
        assertFalse(store.find(account.id()).isPresent());
        assertTrue(store.find(other.id()).isPresent(), "Andere Konten bleiben");
        assertEquals(new AccountPurge.Result(0, 0), purge.run(100), "Ein zweiter Lauf findet nichts mehr");
    }

    @Test
    void versuchtEsSpaeterErneutWennDerAnmeldedienstScheitert() {
        Account account = accounts.signIn(HASAN);
        accounts.requestDeletion(account.id());
        AccountPurge purge = new AccountPurge(store, provider, clock);
        provider.unavailable = true;
        assertEquals(new AccountPurge.Result(0, 1), purge.run(100));
        assertTrue(store.find(account.id()).isPresent(), "Gesperrt, aber noch nicht gelöscht");
        provider.unavailable = false;
        assertEquals(new AccountPurge.Result(1, 0), purge.run(100));
    }

    @Test
    void loeschtOhneFristSofortUndNieAktiveKonten() {
        Account active = accounts.signIn(OTHER);
        Account requested = accounts.signIn(HASAN);
        accounts.requestDeletion(requested.id());
        AccountPurge purge = new AccountPurge(store, provider, clock);
        assertEquals(AccountPurge.Outcome.NOT_REQUESTED, purge.purge(active.id()));
        assertEquals(AccountPurge.Outcome.PURGED, purge.purge(requested.id()), "Ohne Frist, im selben Augenblick");
        assertEquals(AccountPurge.Outcome.NOT_REQUESTED, purge.purge(requested.id()), "Eine Wiederholung findet nichts");
        assertFalse(store.purge(active.id()), "Ein aktives Konto lässt sich nicht bereinigen");
        assertTrue(store.find(active.id()).isPresent());
        assertEquals(List.of(HASAN), provider.deleted, "Beim Anmeldedienst bleibt ein aktives Konto unberührt");
    }

    @Test
    void loeschtNieGleichzeitigMitEinemAnderenLaufUndVerliertKeinenAuftrag() {
        Account account = accounts.signIn(HASAN);
        accounts.requestDeletion(account.id());
        AccountPurge purge = new AccountPurge(store, provider, clock);
        store.claimedElsewhere.add(account.id());
        assertEquals(AccountPurge.Outcome.IN_PROGRESS, purge.purge(account.id()));
        assertEquals(new AccountPurge.Result(0, 0), purge.run(100), "Der zweite Lauf überspringt das Konto");
        assertTrue(provider.deleted.isEmpty(), "Kein doppelter Aufruf beim Anmeldedienst");
        store.claimedElsewhere.remove(account.id());
        assertEquals(AccountPurge.Outcome.PURGED, purge.purge(account.id()), "Nach dem Abbruch des anderen Laufs");
        assertEquals(List.of(HASAN), provider.deleted);
    }

    @Test
    void liefertBeiEinerLoeschanfrageWaehrendDerLoeschungKeinKonto() {
        Account account = accounts.signIn(HASAN);
        accounts.requestDeletion(account.id());
        new AccountPurge(store, provider, clock).purge(account.id());
        assertEquals(Optional.empty(), accounts.requestDeletion(account.id()), "Schon gelöscht: kein Fehler");
        assertEquals(Optional.empty(), accounts.requestDeletion(HASAN));
    }

    @Test
    void vermerktGescheiterteVersucheUndMeldetUeberfaelligeLoeschungen() {
        Account account = accounts.signIn(HASAN);
        accounts.requestDeletion(account.id());
        provider.unavailable = true;
        AccountPurge purge = new AccountPurge(store, provider, clock);
        assertEquals(AccountPurge.Outcome.RETRY_LATER, purge.purge(account.id()));
        assertEquals(AccountPurge.Outcome.RETRY_LATER, purge.purge(account.id()));
        assertEquals(2, store.purgeAttempts.get(account.id()));
        assertEquals(NOW, store.lastPurgeFailure.get(account.id()));
        assertEquals(0, purge.overdue(Duration.ofHours(1)), "Gerade erst angefragt");
        AccountPurge later = new AccountPurge(store, provider, Clock.offset(clock, Duration.ofHours(2)));
        assertEquals(1, later.overdue(Duration.ofHours(1)), "Hängt seit zwei Stunden");
        provider.unavailable = false;
        assertEquals(AccountPurge.Outcome.PURGED, later.purge(account.id()));
        assertEquals(0, later.overdue(Duration.ofHours(1)));
        assertFalse(store.purgeAttempts.containsKey(account.id()), "Mit dem Konto gehen auch die Vermerke");
    }

    @Test
    void exportiertNurAktiveKontenMitDerEigenenId() {
        Account account = accounts.signIn(HASAN);
        List<UUID> exported = new ArrayList<>();
        AccountExport export = new AccountExport(userId -> store.find(userId).map(Account::active).orElse(false),
                (userId, at) -> {
                    exported.add(userId);
                    return "{}";
                }, clock);
        assertEquals("{}", export.export(account.id()));
        assertEquals(List.of(account.id()), exported);
        accounts.requestDeletion(account.id());
        assertThrows(AccountLockedException.class, () -> export.export(account.id()));
    }
}
