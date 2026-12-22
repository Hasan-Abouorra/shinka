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
        assertEquals(Optional.of(NOW), accounts.requestDeletion(account.id()));
        Accounts later = new Accounts(new JdbcAccounts(() -> connection), devices, provider,
                Clock.offset(CLOCK, Duration.ofHours(1)), random);
        assertEquals(Optional.of(NOW), later.requestDeletion(account.id()));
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
    void nimmtNeueLoeschungenVorWiederholtGescheiterten() {
        Account stuck = accounts.signIn(new Identity("https://auth.test/v1", "haengt-fest"));
        Account waiting = accounts.signIn(new Identity("https://auth.test/v1", "wartet"));
        Account fresh = accounts.signIn(new Identity("https://auth.test/v1", "frisch"));
        JdbcAccounts store = new JdbcAccounts(() -> connection);
        store.requestDeletion(stuck.id(), NOW);
        store.requestDeletion(waiting.id(), NOW.plusSeconds(1));
        store.requestDeletion(fresh.id(), NOW.plusSeconds(2));
        store.recordPurgeFailure(stuck.id(), NOW.plusSeconds(20));
        store.recordPurgeFailure(waiting.id(), NOW.plusSeconds(10));
        assertEquals(List.of(fresh.id(), waiting.id(), stuck.id()), store.dueForPurge(NOW.plusSeconds(30), 10),
                "Noch nie versuchte zuerst, dann die am längsten nicht versuchten: Ein hängendes Konto hält keins auf");
        assertEquals(List.of(fresh.id()), store.dueForPurge(NOW.plusSeconds(30), 1));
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
    void exportiertVokabelnAlsCsvMitSpaltenAllerVorlagenUndNurAusDemEigenenKonto() throws SQLException {
        Account mine = accounts.signIn(new Identity("https://auth.test/v1", "vokabeln"));
        Account other = accounts.signIn(new Identity("https://auth.test/v1", "vokabeln-fremd"));
        AccountData.fillLanguageTables(connection, mine.id(), this::newId);
        AccountData.fillLanguageTables(connection, other.id(), this::newId);
        UUID arabic = newId();
        UUID template = newId();
        execute("INSERT INTO languages (id, user_id, name, code) VALUES (?, ?, 'Arabisch', 'ar')", arabic, mine.id());
        execute("INSERT INTO vocab_templates (id, user_id, language_id, payload, payload_version) VALUES (?, ?, ?, "
                + "'{\"v\": 1, \"fields\": [{\"key\": \"word\"}, {\"key\": \"vocalized\"}, {\"key\": \"meaning\"}]}', 1)",
                template, mine.id(), arabic);
        execute("INSERT INTO vocab_entries (id, user_id, language_id, template_id, payload, payload_version) VALUES (?, ?, ?, ?, "
                + "'{\"v\": 1, \"fields\": [{\"key\": \"word\", \"value\": \"كتاب\"}, {\"key\": \"vocalized\", "
                + "\"value\": \"كِتَاب\"}, {\"key\": \"meaning\", \"value\": \" Buch, Heft \"}]}', 1)",
                newId(), mine.id(), arabic, template);
        execute("UPDATE vocab_entries SET tags = '[]' WHERE user_id = ? AND language_id = ?", mine.id(), arabic);

        String csv = new JdbcVocabularyCsv(() -> connection).exportCsv(mine.id());
        assertEquals(JdbcVocabularyCsv.BYTE_ORDER_MARK
                + "language,code,word,vocalized,meaning,tags\r\n"
                + "Arabisch,ar,كتاب,كِتَاب,\" Buch, Heft \",\r\n"
                + "Spanisch,es,beber,,trinken,Essen\r\n", csv);
        assertEquals(csv, new JdbcVocabularyCsv(() -> connection).exportCsv(mine.id()), "Wiederholte Exporte sind gleich");
        assertEquals(1 + 1, new JdbcVocabularyCsv(() -> connection).exportCsv(other.id()).split("\r\n").length,
                "Das andere Konto bekommt nur seine eine Zeile unter der Kopfzeile");
        Account empty = accounts.signIn(new Identity("https://auth.test/v1", "vokabeln-leer"));
        assertEquals(JdbcVocabularyCsv.BYTE_ORDER_MARK + "language,code,tags\r\n",
                new JdbcVocabularyCsv(() -> connection).exportCsv(empty.id()));
        assertEquals("\"a\"\"b\"", JdbcVocabularyCsv.cell("a\"b"));
        assertEquals("plain", JdbcVocabularyCsv.cell("plain"));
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
        AccountData.fillEveryTable(connection, user, this::newId);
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
