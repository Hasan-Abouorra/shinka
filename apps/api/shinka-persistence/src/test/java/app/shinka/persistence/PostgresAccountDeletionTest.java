package app.shinka.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.domain.account.Account;
import app.shinka.domain.account.AccountPurge;
import app.shinka.domain.account.Accounts;
import app.shinka.domain.account.Identity;
import app.shinka.domain.account.IdentityProviderAdmin;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Endgültige Kontolöschung mit echten, getrennten Transaktionen gegen PostgreSQL (ADR 0017): Fehler beim
 * Anmeldedienst, Fehler in der Datenbank nach der Löschung beim Anmeldedienst, zwei gleichzeitige Läufe und
 * der Abbruch eines Laufs. Jeder {@link Run} steht für eine Instanz der API mit eigener Verbindung. Anders
 * als die übrigen Tests schreibt diese Klasse festgeschriebene Daten; ihr Schema verschwindet am Ende.
 */
class PostgresAccountDeletionTest {

    private static final Clock CLOCK = Clock.systemUTC();
    private static final String ISSUER = "https://auth.test/v1";
    private static TestDatabase database;

    private final Random random = new Random();
    private final Provider provider = new Provider();

    @BeforeAll
    static void createSchema() throws SQLException {
        Optional<TestDatabase> configured = TestDatabase.fromEnvironment();
        Assumptions.assumeTrue(configured.isPresent(), "Keine Testdatenbank konfiguriert (shinka.test.jdbcUrl)");
        database = configured.get();
        database.create();
    }

    @AfterAll
    static void dropSchema() throws SQLException {
        if (database != null) {
            database.drop();
        }
    }

    @Test
    void loeschtNachGescheitertemVersuchBeimAnmeldedienstVollstaendigUndNurEinmal() throws Exception {
        try (Run api = new Run(); Run maintenance = new Run()) {
            Identity identity = new Identity(ISSUER, "scheitert-zuerst");
            UUID userId = api.newAccountWithData(identity);
            assertTrue(api.requestDeletion(identity).isPresent());

            provider.unavailable = true;
            assertEquals(AccountPurge.Outcome.RETRY_LATER, api.attempt(userId), "Der Anmeldedienst antwortet nicht");
            assertEquals("deletion_requested", maintenance.text("SELECT status FROM users WHERE id = ?", userId),
                    "Das Konto bleibt gesperrt");
            assertEquals(1, maintenance.count("SELECT purge_attempts FROM users WHERE id = ?", userId));
            assertEquals(1, maintenance.count("SELECT count(*) FROM users WHERE id = ? AND last_purge_failure_at IS NOT NULL",
                    userId), "Der Fehlversuch ist vermerkt");
            assertTrue(maintenance.rows(userId) > 1, "Noch nichts gelöscht");

            provider.unavailable = false;
            assertTrue(maintenance.pending().contains(userId), "Der Wartungslauf findet die offene Löschung");
            assertEquals(AccountPurge.Outcome.PURGED, maintenance.attempt(userId));
            assertEquals(Set.of(identity), provider.deleted, "Bei Supabase gelöscht");
            assertEquals(0, maintenance.rows(userId), "In PostgreSQL vollständig gelöscht");
            assertEquals(0, maintenance.count("SELECT count(*) FROM identities WHERE subject = ?", identity.subject()));

            int callsBefore = provider.calls(identity);
            assertFalse(maintenance.pending().contains(userId), "Der nächste Wartungslauf findet nichts mehr");
            assertEquals(AccountPurge.Outcome.NOT_REQUESTED, maintenance.attempt(userId), "Kein Fehler, nichts doppelt");
            assertEquals(callsBefore, provider.calls(identity), "Kein weiterer Aufruf beim Anmeldedienst");
        }
    }

    @Test
    void loestEinenAbbruchNachDerLoeschungBeimAnmeldedienstAuf() throws Exception {
        try (Run api = new Run(); Run maintenance = new Run()) {
            Identity identity = new Identity(ISSUER, "datenbank-scheitert");
            UUID userId = api.newAccountWithData(identity);
            api.requestDeletion(identity);
            api.failDeletionInDatabase(userId);

            assertEquals(AccountPurge.Outcome.RETRY_LATER, api.attempt(userId),
                    "Supabase hat gelöscht, die Transaktion in PostgreSQL scheitert");
            assertEquals(Set.of(identity), provider.deleted);
            assertEquals("deletion_requested", maintenance.text("SELECT status FROM users WHERE id = ?", userId));
            assertEquals(1, maintenance.count("SELECT purge_attempts FROM users WHERE id = ?", userId));
            assertEquals(1, maintenance.count("SELECT count(*) FROM identities WHERE subject = ?", identity.subject()),
                    "Die Transaktion ist vollständig zurückgerollt");

            api.allowDeletionInDatabase(userId);
            assertEquals(AccountPurge.Outcome.PURGED, maintenance.attempt(userId),
                    "Der Anmeldedienst meldet die Identität als schon gelöscht; das gilt als erledigt");
            assertEquals(2, provider.calls(identity));
            assertEquals(0, maintenance.rows(userId));
            assertEquals(AccountPurge.Outcome.NOT_REQUESTED, maintenance.attempt(userId));
            assertEquals(2, provider.calls(identity), "Nichts doppelt");
        }
    }

    @Test
    void loeschtNieInZweiLaeufenZugleichUndGibtDieLoeschungBeimAbbruchFrei() throws Exception {
        Identity identity = new Identity(ISSUER, "zwei-instanzen");
        UUID userId;
        try (Run api = new Run()) {
            userId = api.newAccountWithData(identity);
            api.requestDeletion(identity);
        }
        try (Run first = new Run(); Run second = new Run()) {
            long firstSession = first.count("SELECT pg_backend_pid()");
            assertTrue(first.claim(userId), "Der erste Lauf reserviert das Konto");
            long started = System.nanoTime();
            assertEquals(AccountPurge.Outcome.IN_PROGRESS, second.attempt(userId), "Der zweite Lauf überspringt es");
            assertTrue(Duration.ofNanos(System.nanoTime() - started).compareTo(Duration.ofSeconds(2)) < 0,
                    "Ohne zu warten");
            assertEquals(0, provider.calls(identity), "Kein doppelter Aufruf beim Anmeldedienst");

            first.connection.close(); // Abbruch ohne Bestätigung: PostgreSQL beendet Transaktion und Sperre
            second.awaitSessionEnd(firstSession);
            assertEquals(AccountPurge.Outcome.PURGED, second.attempt(userId),
                    "Nach dem Abbruch des ersten Laufs geht die Löschung nicht verloren");
            assertEquals(1, provider.calls(identity));
            assertEquals(0, second.rows(userId));
        }
    }

    @Test
    void gibtEinKontoFreiWennDerLaufDerEsReserviertHatHaengt() throws Exception {
        Identity identity = new Identity(ISSUER, "haengt");
        UUID userId;
        try (Run api = new Run()) {
            userId = api.newAccountWithData(identity);
            api.requestDeletion(identity);
        }
        try (Run hanging = new Run(); Run next = new Run()) {
            assertTrue(new JdbcAccounts(() -> hanging.connection, Duration.ofSeconds(1)).claimForPurge(userId),
                    "Ein Lauf reserviert das Konto und tut danach nichts mehr, ohne Abbruch der Verbindung");
            assertEquals(AccountPurge.Outcome.IN_PROGRESS, next.attempt(userId));
            AccountPurge.Outcome outcome = AccountPurge.Outcome.IN_PROGRESS;
            long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
            while (outcome == AccountPurge.Outcome.IN_PROGRESS && System.nanoTime() < deadline) {
                Thread.sleep(200);
                outcome = next.attempt(userId);
            }
            assertEquals(AccountPurge.Outcome.PURGED, outcome, "PostgreSQL beendet die hängende Sitzung samt Sperre");
            assertFalse(hanging.connection.isValid(2));
            assertEquals(1, provider.calls(identity));
            assertEquals(0, next.rows(userId));
        }
    }

    @Test
    void setztDieGrenzeFuerHaengendeLaeufeNurFuerDieLoeschtransaktion() throws Exception {
        Identity identity = new Identity(ISSUER, "grenze");
        try (Run api = new Run()) {
            UUID userId = api.newAccountWithData(identity);
            String before = api.text("SHOW idle_in_transaction_session_timeout");
            api.requestDeletion(identity);
            assertTrue(api.claim(userId));
            assertEquals("2min", AccountData.text(api.connection, "SHOW idle_in_transaction_session_timeout"));
            api.connection.rollback();
            assertEquals(before, api.text("SHOW idle_in_transaction_session_timeout"), "Danach gilt wieder die Vorgabe");
            assertEquals(AccountPurge.Outcome.PURGED, api.attempt(userId));
        }
    }

    @Test
    void liefertBeiEinerLoeschanfrageWaehrendDerLoeschungKeinKontoStattEinesFehlers() throws Exception {
        Identity identity = new Identity(ISSUER, "doppelt-gefragt");
        try (Run purging = new Run(); Run retry = new Run()) {
            UUID userId = purging.newAccountWithData(identity);
            purging.requestDeletion(identity);
            assertTrue(purging.claim(userId), "Die Löschung läuft und hält das Konto");
            CompletableFuture<Optional<Accounts.DeletionRequest>> repeated =
                    CompletableFuture.supplyAsync(() -> retry.requestDeletion(identity));
            Thread.sleep(300);
            assertFalse(repeated.isDone(), "Die wiederholte Anfrage wartet auf die laufende Löschung");
            purging.finishClaimedPurge(userId);
            assertEquals(Optional.empty(), repeated.get(10, TimeUnit.SECONDS), "Schon gelöscht: kein Konto, kein Fehler");
        }
    }

    /** Eine Instanz der API: eigene Verbindung, eigene Transaktionen, dieselben Bausteine wie im Betrieb. */
    private final class Run implements AutoCloseable {

        final Connection connection;
        private final Accounts accounts;
        private final AccountPurge purge;

        Run() throws SQLException {
            connection = database.connect();
            // Wartet ein Test ungewollt auf eine Sperre, scheitert er nach fünf Sekunden, statt zu hängen.
            AccountData.execute(connection, "SET lock_timeout = '5s'");
            connection.commit();
            ConnectionSource source = () -> connection;
            accounts = new Accounts(new JdbcAccounts(source), new JdbcDeviceRegistry(source), provider, CLOCK, random);
            purge = new AccountPurge(new JdbcAccounts(source), provider, CLOCK);
        }

        UUID newAccountWithData(Identity identity) throws SQLException {
            Account account = accounts.signIn(identity);
            AccountData.fillEveryTable(connection, account.id(), this::newId);
            connection.commit();
            return account.id();
        }

        Optional<Accounts.DeletionRequest> requestDeletion(Identity identity) {
            return inTransaction(() -> accounts.requestDeletion(identity));
        }

        /** Ein Versuch wie in {@code AccountDeletion} der API: eigene Transaktion, Fehler danach vermerkt. */
        AccountPurge.Outcome attempt(UUID userId) {
            try {
                return inTransaction(() -> purge.purge(userId));
            } catch (PersistenceException failure) {
                inTransaction(() -> {
                    purge.recordFailure(userId);
                    return null;
                });
                return AccountPurge.Outcome.RETRY_LATER;
            }
        }

        List<UUID> pending() {
            return inTransaction(() -> purge.pending(50));
        }

        /** Reserviert das Konto und hält die Transaktion offen, wie ein laufender Versuch. */
        boolean claim(UUID userId) {
            return new JdbcAccounts(() -> connection).claimForPurge(userId);
        }

        /** Beendet einen mit {@link #claim} begonnenen Versuch in derselben Transaktion. */
        void finishClaimedPurge(UUID userId) throws SQLException {
            JdbcAccounts store = new JdbcAccounts(() -> connection);
            store.identitiesOf(userId).forEach(provider::deleteUser);
            assertTrue(store.purge(userId));
            connection.commit();
        }

        void failDeletionInDatabase(UUID userId) throws SQLException {
            String name = trigger(userId);
            AccountData.execute(connection, "CREATE FUNCTION " + name + "() RETURNS trigger LANGUAGE plpgsql AS "
                    + "$$ BEGIN RAISE EXCEPTION 'Testfehler beim Löschen'; END; $$");
            AccountData.execute(connection, "CREATE TRIGGER " + name + " BEFORE DELETE ON users FOR EACH ROW "
                    + "WHEN (OLD.id = '" + userId + "'::uuid) EXECUTE FUNCTION " + name + "()");
            connection.commit();
        }

        void allowDeletionInDatabase(UUID userId) throws SQLException {
            String name = trigger(userId);
            AccountData.execute(connection, "DROP TRIGGER " + name + " ON users");
            AccountData.execute(connection, "DROP FUNCTION " + name + "()");
            connection.commit();
        }

        /**
         * Wartet, bis PostgreSQL die Sitzung beendet hat. Schließt ein Client seine Verbindung, wartet er darauf
         * nicht: Der Serverprozess bricht Transaktion und Sperren erst kurz danach ab. Aus pg_stat_activity
         * verschwindet er erst nach diesem Abbruch.
         */
        void awaitSessionEnd(long session) throws Exception {
            long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
            while (count("SELECT count(*) FROM pg_stat_activity WHERE pid = ?", session) > 0) {
                assertTrue(System.nanoTime() < deadline, "PostgreSQL beendet die Sitzung des abgebrochenen Laufs");
                Thread.sleep(20);
            }
        }

        /** Zeilen des Kontos in allen Tabellen; bestätigt sofort, damit keine Lesesperre liegen bleibt. */
        long rows(UUID userId) throws SQLException {
            long value = AccountData.rowsOf(connection, userId);
            connection.commit();
            return value;
        }

        long count(String sql, Object... parameters) throws SQLException {
            long value = AccountData.count(connection, sql, parameters);
            connection.commit();
            return value;
        }

        String text(String sql, Object... parameters) throws SQLException {
            String value = AccountData.text(connection, sql, parameters);
            connection.commit();
            return value;
        }

        private <T> T inTransaction(Supplier<T> work) {
            try {
                T result = work.get();
                connection.commit();
                return result;
            } catch (RuntimeException failure) {
                rollback();
                throw failure;
            } catch (Error failure) {
                rollback();
                throw failure;
            } catch (Exception unexpected) {
                rollback();
                throw new IllegalStateException(unexpected);
            }
        }

        private void rollback() {
            try {
                connection.rollback();
            } catch (SQLException error) {
                throw new IllegalStateException(error);
            }
        }

        private UUID newId() {
            return app.shinka.domain.sync.Ids.newUuidV7(CLOCK.millis(), random);
        }

        private static String trigger(UUID userId) {
            return "test_fail_purge_" + userId.toString().replace("-", "");
        }

        @Override
        public void close() throws SQLException {
            try {
                if (!connection.isClosed()) {
                    connection.rollback();
                }
            } catch (SQLException sessionGone) {
                // Die Sitzung ist schon beendet, etwa von PostgreSQL nach der Grenze für hängende Läufe.
            } finally {
                connection.close();
            }
        }
    }

    /**
     * Anmeldedienst im Speicher wie Supabase: Eine schon gelöschte Identität zu löschen ist kein Fehler
     * (dort 404). Er zählt jeden Aufruf und kann ausfallen.
     */
    private static final class Provider implements IdentityProviderAdmin {

        final Set<Identity> deleted = ConcurrentHashMap.newKeySet();
        private final Map<Identity, AtomicInteger> calls = new ConcurrentHashMap<>();
        volatile boolean unavailable;

        @Override
        public boolean exists(Identity identity) {
            return !deleted.contains(identity);
        }

        @Override
        public void deleteUser(Identity identity) {
            calls.computeIfAbsent(identity, key -> new AtomicInteger()).incrementAndGet();
            if (unavailable) {
                throw new IllegalStateException("Anmeldedienst nicht erreichbar");
            }
            deleted.add(identity);
        }

        int calls(Identity identity) {
            AtomicInteger count = calls.get(identity);
            return count == null ? 0 : count.get();
        }
    }
}
