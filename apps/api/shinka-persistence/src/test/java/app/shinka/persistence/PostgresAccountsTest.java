package app.shinka.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.domain.account.Account;
import app.shinka.domain.account.AccountExport;
import app.shinka.domain.account.AccountPurge;
import app.shinka.domain.account.Accounts;
import app.shinka.domain.account.Identity;
import app.shinka.domain.account.IdentityProviderAdmin;
import app.shinka.domain.account.UnknownIdentityException;
import app.shinka.domain.sync.AccountLockedException;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.DeviceRevokedException;
import app.shinka.domain.sync.Devices;
import app.shinka.domain.sync.FieldStamp;
import app.shinka.domain.sync.OpType;
import app.shinka.domain.sync.SyncTokens;
import app.shinka.domain.sync.UploadOperation;
import app.shinka.domain.sync.UploadPorts;
import app.shinka.domain.sync.UploadProcessor;
import app.shinka.domain.sync.UploadStatus;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Konten, Geräte, Export und Kontolöschung gegen PostgreSQL (Roadmap-Schritt 2, ADR 0017). */
class PostgresAccountsTest {

    private static final Instant NOW = Instant.parse("2026-12-08T17:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static final String STAMP_DEVICE = "0193a5b0-7c00-7000-8000-00000000d001";
    private static TestDatabase database;

    private final Random random = new Random(11);
    private Connection connection;
    private SchemaCatalog catalog;
    private Accounts accounts;
    private JdbcDeviceRegistry devices;
    private JdbcAccountGate gate;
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

    @BeforeEach
    void open() throws SQLException {
        connection = database.connect();
        ConnectionSource source = () -> connection;
        catalog = SchemaCatalog.load(connection);
        devices = new JdbcDeviceRegistry(source);
        gate = new JdbcAccountGate(source);
        accounts = new Accounts(new JdbcAccounts(source), devices, provider, CLOCK, random);
    }

    @AfterEach
    void rollback() throws SQLException {
        if (connection != null) {
            connection.rollback();
            connection.close();
        }
    }

    @Test
    void legtBeiWiederholterAnmeldungKeinZweitesKontoAn() throws SQLException {
        Identity identity = new Identity("https://auth.test/v1", "hasan");
        Account first = accounts.signIn(identity);
        assertEquals(first, accounts.signIn(identity));
        assertEquals(1, count("SELECT count(*) FROM identities WHERE subject = 'hasan'"));
        assertEquals(1, count("SELECT count(*) FROM users WHERE id = ?", first.id()));
    }

    @Test
    void legtBeiGleichzeitigerErsterAnmeldungNurEinKontoAn() throws Exception {
        Identity identity = new Identity("https://auth.test/v1", "gleichzeitig-" + UUID.randomUUID());
        try (Connection first = database.connect(); Connection second = database.connect()) {
            Accounts viaFirst = new Accounts(new JdbcAccounts(() -> first), new JdbcDeviceRegistry(() -> first), provider,
                    CLOCK, new Random(1));
            Accounts viaSecond = new Accounts(new JdbcAccounts(() -> second), new JdbcDeviceRegistry(() -> second), provider,
                    CLOCK, new Random(2));
            Account winner = viaFirst.signIn(identity);
            CompletableFuture<Account> waiting = CompletableFuture.supplyAsync(() -> viaSecond.signIn(identity));
            Thread.sleep(300);
            assertFalse(waiting.isDone(), "Die zweite Anmeldung wartet auf die erste");
            first.commit();
            Account resolved = waiting.get(10, TimeUnit.SECONDS);
            second.commit();
            assertEquals(winner.id(), resolved.id());
        }
        try (Connection fresh = database.connect()) {
            assertEquals(1, count(fresh, "SELECT count(*) FROM identities WHERE subject = ?", identity.subject()));
            assertEquals(0, count(fresh, "SELECT count(*) FROM users u WHERE NOT EXISTS "
                    + "(SELECT 1 FROM identities i WHERE i.user_id = u.id)"), "Kein leeres zweites Konto bleibt zurück");
        }
    }

    @Test
    void sperrtNachDerLoeschanfrageUndBehaeltDenErstenZeitpunkt() throws SQLException {
        Account account = accounts.signIn(new Identity("https://auth.test/v1", "loeschen"));
        SyncTokens tokens = tokens();
        UUID phone = newId();
        tokens.issue(account.id(), phone, 0);
        assertEquals(NOW, accounts.requestDeletion(account.id()));
        Accounts later = new Accounts(new JdbcAccounts(() -> connection), devices, provider,
                Clock.offset(CLOCK, Duration.ofHours(1)), random);
        assertEquals(NOW, later.requestDeletion(account.id()));
        assertFalse(gate.isActive(account.id()));
        assertEquals("account_deleted", text("SELECT revoke_reason FROM device_sync_states WHERE device_id = ?", phone));
        assertThrows(AccountLockedException.class, () -> tokens.issue(account.id(), newId(), 0));
    }

    @Test
    void loeschtAlleDatenDesKontosInJederTabelleUndNichtsVonAnderen() throws SQLException {
        Account leaving = accounts.signIn(new Identity("https://auth.test/v1", "geht"));
        Account staying = accounts.signIn(new Identity("https://auth.test/v1", "bleibt"));
        fillEveryTable(leaving.id());
        fillEveryTable(staying.id());
        accounts.requestDeletion(leaving.id());
        AccountPurge purge = new AccountPurge(new JdbcAccounts(() -> connection), provider, CLOCK);
        assertEquals(new AccountPurge.Result(1, 0), purge.run(100));
        assertEquals(List.of(new Identity("https://auth.test/v1", "geht")), provider.deleted);
        for (String table : userTables()) {
            assertEquals(0, count("SELECT count(*) FROM " + table + " WHERE user_id = ?", leaving.id()), table);
            assertTrue(count("SELECT count(*) FROM " + table + " WHERE user_id = ?", staying.id()) > 0,
                    table + ": Daten des anderen Kontos bleiben");
        }
        assertEquals(0, count("SELECT count(*) FROM users WHERE id = ?", leaving.id()));
        assertEquals(new AccountPurge.Result(0, 0), purge.run(100), "Ein zweiter Lauf löscht nichts doppelt");
        assertThrows(UnknownIdentityException.class, () -> accounts.signIn(new Identity("https://auth.test/v1", "geht")),
                "Ein altes Token bringt das Konto nicht zurück");
        assertEquals(0, count("SELECT count(*) FROM identities WHERE subject = 'geht'"));
    }

    @Test
    void vermerktGescheiterteLoeschversucheUndZaehltUeberfaellige() throws SQLException {
        Account account = accounts.signIn(new Identity("https://auth.test/v1", "haengt"));
        accounts.requestDeletion(account.id());
        provider.unavailable = true;
        AccountPurge purge = new AccountPurge(new JdbcAccounts(() -> connection), provider, CLOCK);
        assertEquals(AccountPurge.Outcome.RETRY_LATER, purge.purge(account.id()));
        assertEquals(AccountPurge.Outcome.RETRY_LATER, purge.purge(account.id()));
        assertEquals(2, count("SELECT purge_attempts FROM users WHERE id = ?", account.id()));
        assertEquals("true", text("SELECT (last_purge_failure_at = ?::timestamptz)::text FROM users WHERE id = ?",
                NOW.toString(), account.id()));
        AccountPurge later = new AccountPurge(new JdbcAccounts(() -> connection), provider,
                Clock.offset(CLOCK, Duration.ofHours(2)));
        assertEquals(0, purge.overdue(Duration.ofHours(1)));
        assertEquals(1, later.overdue(Duration.ofHours(1)));
        provider.unavailable = false;
        assertEquals(AccountPurge.Outcome.PURGED, later.purge(account.id()));
        assertEquals(0, later.overdue(Duration.ofHours(1)));
    }

    @Test
    void mustertEinGeraetNach180TagenOhneKontaktAusAuchOhneWartungsaufgabe() throws SQLException {
        Account account = accounts.signIn(new Identity("https://auth.test/v1", "lange-weg"));
        UUID tablet = newId();
        UUID laptop = newId();
        tokens().issue(account.id(), tablet, 0);
        tokens().issue(account.id(), laptop, 0);
        execute("UPDATE device_sync_states SET last_seen_at = now() - interval '181 days' WHERE device_id IN (?, ?)",
                tablet, laptop);
        UUID quest = newId();
        String stamp = new FieldStamp(NOW.toEpochMilli(), 0, STAMP_DEVICE).text();
        List<UploadOperation> oldUpload = List.of(new UploadOperation(OpType.PUT, "quests", quest, Map.of("title", "Alt",
                "lens", "fitness", "payload", Map.of("v", 1), "field_versions", Map.of("*", stamp))));
        assertThrows(DeviceRevokedException.class, () -> processor().process(account.id(), tablet, oldUpload));
        assertThrows(DeviceRevokedException.class, () -> tokens().issue(account.id(), laptop, 0));
        assertEquals(0, count("SELECT count(*) FROM quests WHERE id = ?", quest), "Der alte Upload kommt nicht an");
        assertEquals(List.of(DeviceRegistry.RevokeReason.INACTIVE, DeviceRegistry.RevokeReason.INACTIVE),
                new Devices(devices).list(account.id()).stream().map(Devices.DeviceStatus::revokeReason).toList());
    }

    @Test
    void exportiertJedeEigeneZeileGenauEinmalUndNichtsVonAnderen() throws SQLException {
        Account mine = accounts.signIn(new Identity("https://auth.test/v1", "export"));
        Account other = accounts.signIn(new Identity("https://auth.test/v1", "fremd"));
        fillEveryTable(mine.id());
        fillEveryTable(other.id());
        AccountExport export = new AccountExport(gate, new JdbcAccountExport(() -> connection, catalog), CLOCK);
        String json = export.export(mine.id());
        assertFalse(json.contains(other.id().toString()), "Kein Bezug auf das andere Konto");
        for (String table : userTables()) {
            assertEquals(count("SELECT count(*) FROM " + table + " WHERE user_id = ?", mine.id()),
                    count("SELECT json_array_length((?::json) -> 'tables' -> ?)", json, table), table);
        }
        assertEquals(1, count("SELECT json_array_length((?::json) -> 'tables' -> 'users')", json));
        String again = export.export(mine.id());
        assertEquals("true", text("SELECT (((?::jsonb) -> 'tables') = ((?::jsonb) -> 'tables'))::text", json, again),
                "Wiederholte Exporte liefern dieselben Daten");
    }

    @Test
    void zeigtUndEntferntNurGeraeteDesEigenenKontos() throws SQLException {
        Account mine = accounts.signIn(new Identity("https://auth.test/v1", "geraete"));
        Account other = accounts.signIn(new Identity("https://auth.test/v1", "nachbar"));
        UUID myPhone = newId();
        UUID theirPhone = newId();
        tokens().issue(mine.id(), myPhone, 0);
        tokens().issue(other.id(), theirPhone, 3);
        Devices manager = new Devices(devices);
        assertEquals(List.of(myPhone), manager.list(mine.id()).stream().map(Devices.DeviceStatus::deviceId).toList());
        assertFalse(manager.remove(mine.id(), theirPhone), "Ein fremdes Gerät lässt sich nicht abmelden");
        assertFalse(devices.isRevoked(other.id(), theirPhone));
        assertTrue(manager.signOut(mine.id(), myPhone));
        assertEquals(DeviceRegistry.RevokeReason.SIGNED_OUT, manager.list(mine.id()).getFirst().revokeReason());
        assertThrows(DeviceRevokedException.class, () -> tokens().issue(mine.id(), myPhone, 0));
        assertEquals(1, count("SELECT count(*) FROM device_sync_states WHERE device_id = ? AND last_drained_at IS NULL",
                theirPhone), "Mit wartenden Uploads gilt die Queue nicht als übertragen");
    }

    @Test
    void erreichtMitFremdenIdsKeineDatenAndererKonten() throws SQLException {
        Account mine = accounts.signIn(new Identity("https://auth.test/v1", "angreifer"));
        Account other = accounts.signIn(new Identity("https://auth.test/v1", "opfer"));
        UUID theirQuest = newId();
        execute("INSERT INTO quests (id, user_id, title, lens, payload, payload_version) "
                + "VALUES (?, ?, 'Geheim', 'fitness', '{\"v\": 1}', 1)", theirQuest, other.id());
        UploadProcessor processor = processor();
        String stamp = new FieldStamp(NOW.toEpochMilli(), 0, STAMP_DEVICE).text();
        Map<String, Object> change = new HashMap<>(Map.of("title", "Übernommen", "field_versions", Map.of("*", stamp)));
        List<UploadOperation> attempts = List.of(
                new UploadOperation(OpType.PATCH, "quests", theirQuest, change),
                new UploadOperation(OpType.DELETE, "quests", theirQuest, Map.of()),
                new UploadOperation(OpType.PUT, "quests", theirQuest,
                        Map.of("title", "x", "lens", "fitness", "payload", Map.of("v", 1), "field_versions", Map.of("*", stamp))));
        assertEquals(List.of(UploadStatus.REJECTED, UploadStatus.REJECTED, UploadStatus.REJECTED),
                processor.process(mine.id(), newId(), attempts).stream().map(result -> result.status()).toList());
        assertEquals("Geheim", text("SELECT title FROM quests WHERE id = ?", theirQuest));
        execute("DELETE FROM quests WHERE id = ?", theirQuest);
        assertEquals(UploadStatus.REJECTED, processor.restore(mine.id(), newId(), List.of(attempts.get(2))).getFirst().status(),
                "Auch einen fremden Löschvermerk kann niemand wiederherstellen");
    }

    /** Anmeldedienst im Speicher: Er kennt jede Identität, bis sie gelöscht ist. */
    private static final class Provider implements IdentityProviderAdmin {

        final List<Identity> deleted = new ArrayList<>();
        boolean unavailable;

        @Override
        public boolean exists(Identity identity) {
            return !deleted.contains(identity);
        }

        @Override
        public void deleteUser(Identity identity) {
            if (unavailable) {
                throw new IllegalStateException("Anmeldedienst nicht erreichbar");
            }
            deleted.add(identity);
        }
    }

    private SyncTokens tokens() {
        return new SyncTokens(gate, devices, claims -> "token", CLOCK, Duration.ofMinutes(60));
    }

    private UploadProcessor processor() {
        ConnectionSource source = () -> connection;
        return new UploadProcessor(new UploadPorts(new JdbcRowStore(source, catalog), new JdbcTombstoneStore(source),
                new JdbcEventStore(source, catalog), (schemaId, payload) -> Optional.empty(),
                new JdbcUploadErrorLog(source, CLOCK), devices, gate, new JdbcStampCorrections(source),
                new SavepointBoundary(source)), CLOCK);
    }

    /** Je Tabelle mit {@code user_id} mindestens eine Zeile, auch Vermerke, Korrekturen und Fehler. */
    private void fillEveryTable(UUID user) throws SQLException {
        UUID campaign = newId();
        UUID mission = newId();
        UUID quest = newId();
        UUID gone = newId();
        UUID device = newId();
        execute("INSERT INTO profiles (id, user_id) VALUES (?, ?)", user, user);
        execute("INSERT INTO devices (id, user_id, platform) VALUES (?, ?, 'ios')", device, user);
        execute("INSERT INTO campaigns (id, user_id, title, stat) VALUES (?, ?, 'Marathon', 'FIT')", campaign, user);
        execute("INSERT INTO missions (id, user_id, campaign_id, title) VALUES (?, ?, ?, 'Grundlage')", mission, user, campaign);
        execute("INSERT INTO quests (id, user_id, mission_id, title, lens, payload, payload_version) "
                + "VALUES (?, ?, ?, 'Lauf', 'fitness', '{\"v\": 1}', 1)", quest, user, mission);
        execute("INSERT INTO quest_items (id, user_id, quest_id, kind, payload, payload_version) "
                + "VALUES (?, ?, ?, 'step', '{\"v\": 1, \"title\": \"Dehnen\"}', 1)", newId(), user, quest);
        execute("INSERT INTO notes (id, user_id, quest_id, body) VALUES (?, ?, ?, 'Notiz')", newId(), user, quest);
        execute("INSERT INTO events (id, user_id, type, occurred_at, local_day, payload) "
                + "VALUES (?, ?, 'focus.session_completed', now(), current_date, '{\"v\": 1}')", newId(), user);
        execute("INSERT INTO upload_errors (id, user_id, op_type, table_name, row_id, reason) "
                + "VALUES (?, ?, 'PUT', 'quests', ?, 'Prüfung nicht erfüllt')", newId(), user, newId());
        execute("INSERT INTO quests (id, user_id, title, lens, payload, payload_version) "
                + "VALUES (?, ?, 'Weg', 'fitness', '{\"v\": 1}', 1)", gone, user);
        execute("DELETE FROM quests WHERE id = ?", gone);
        execute("SELECT touch_device(?, ?, 0)", user, device);
        execute("INSERT INTO stamp_corrections (user_id, original_stamp, table_name, row_id, device_id, corrected_stamp) "
                + "VALUES (?, 'vorher', 'quests', ?, ?, 'nachher')", user, quest, device);
    }

    private List<String> userTables() {
        return catalog.tables().stream().filter(table -> catalog.hasColumn(table, "user_id")).sorted().toList();
    }

    private UUID newId() {
        return app.shinka.domain.sync.Ids.newUuidV7(CLOCK.millis(), random);
    }

    private long count(String sql, Object... parameters) throws SQLException {
        return count(connection, sql, parameters);
    }

    private static long count(Connection target, String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(target, sql, parameters); ResultSet rows = statement.executeQuery()) {
            rows.next();
            return rows.getLong(1);
        }
    }

    private String text(String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters); ResultSet rows = statement.executeQuery()) {
            return rows.next() ? rows.getString(1) : null;
        }
    }

    private void execute(String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters)) {
            statement.execute();
        }
    }

    private static PreparedStatement prepare(Connection target, String sql, Object... parameters) throws SQLException {
        PreparedStatement statement = target.prepareStatement(sql);
        for (int index = 0; index < parameters.length; index++) {
            statement.setObject(index + 1, parameters[index]);
        }
        return statement;
    }
}
