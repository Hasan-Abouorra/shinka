package app.shinka.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.domain.sync.DeviceRevokedException;
import app.shinka.domain.sync.FieldStamp;
import app.shinka.domain.sync.Ids;
import app.shinka.domain.sync.OpType;
import app.shinka.domain.sync.UploadOperation;
import app.shinka.domain.sync.AccountLockedException;
import app.shinka.domain.sync.UploadPorts;
import app.shinka.domain.sync.UploadProcessor;
import app.shinka.domain.sync.UploadResult;
import app.shinka.domain.sync.UploadStatus;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Der ganze Upload-Weg gegen PostgreSQL: Domäne, JDBC-Adapter, Migration V1 mit ihren Triggern
 * und Prüfungen. Jeder Test läuft in einer Transaktion, die am Ende zurückgerollt wird.
 */
class PostgresUploadTest {

    private static final Instant NOW = Instant.parse("2026-12-08T17:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static final String PHONE = "0193a5b0-7c00-7000-8000-00000000d001";
    private static final String LAPTOP = "0193a5b0-7c00-7000-8000-00000000d002";
    private static final long MINUTE = 60_000L;
    private static final long HOUR = 60 * MINUTE;
    private static TestDatabase database;

    private final Random random = new Random(7);
    private final UUID device = UUID.fromString(PHONE);
    private Connection connection;
    private UploadProcessor processor;
    private UUID user;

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
        user = newId();
        execute(connection, "INSERT INTO users (id) VALUES (?)", user);
        processor = processorAt(CLOCK);
    }

    private UploadProcessor processorAt(Clock clock) throws SQLException {
        ConnectionSource source = () -> connection;
        SchemaCatalog catalog = SchemaCatalog.load(connection);
        return new UploadProcessor(new UploadPorts(new JdbcRowStore(source, catalog), new JdbcTombstoneStore(source),
                new JdbcEventStore(source, catalog), (schemaId, payload) -> Optional.empty(),
                new JdbcUploadErrorLog(source, clock), new JdbcDeviceRegistry(source), new JdbcAccountGate(source),
                new JdbcStampCorrections(source), new SavepointBoundary(source)), clock);
    }

    @AfterEach
    void rollback() throws SQLException {
        if (connection != null) {
            connection.rollback();
            connection.close();
        }
    }

    @Test
    void speichertEineQuestMitStempelnNutzlastVersionUndTermin() throws SQLException {
        UUID quest = newId();
        Map<String, Object> data = quest("Push Day");
        data.put("priority", 2);
        data.put("tags", List.of("gym"));
        data.put("due_on", "2026-12-09");
        data.put("due_at", "2026-12-09T17:00:00Z");
        data.put("due_tz", "Europe/Berlin");
        String stamp = stamp(-MINUTE, 0, PHONE);
        assertEquals(UploadStatus.APPLIED, upload(put("quests", quest, data, stamp)).status());
        assertEquals("Push Day", text("SELECT title FROM quests WHERE id = ?", quest));
        assertEquals("1", text("SELECT payload_version::text FROM quests WHERE id = ?", quest));
        assertEquals("[\"gym\"]", text("SELECT tags::text FROM quests WHERE id = ?", quest));
        assertEquals(stamp, text("SELECT field_versions ->> 'due' FROM quests WHERE id = ?", quest));
        assertEquals(stamp, text("SELECT field_versions ->> 'title' FROM quests WHERE id = ?", quest));
        assertEquals("2026-12-09T17:00",
                text("SELECT to_char(due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI') FROM quests WHERE id = ?", quest));
    }

    @Test
    void fuehrtFelderNachStempelnZusammen() throws SQLException {
        UUID quest = newId();
        upload(put("quests", quest, quest("Push Day"), stamp(-HOUR, 0, PHONE)));
        UploadResult newer = upload(patch(quest, Map.of("title", "Neu"), Map.of("title", stamp(-10 * MINUTE, 0, LAPTOP))));
        UploadResult older = upload(patch(quest, Map.of("title", "Alt", "priority", 3),
                Map.of("title", stamp(-20 * MINUTE, 0, PHONE), "priority", stamp(-20 * MINUTE, 0, PHONE))));
        assertEquals(UploadStatus.APPLIED, newer.status());
        assertEquals(UploadStatus.APPLIED, older.status());
        assertTrue(older.reason().contains("title"), older.reason());
        assertEquals("Neu", text("SELECT title FROM quests WHERE id = ?", quest));
        assertEquals("3", text("SELECT priority::text FROM quests WHERE id = ?", quest));
        assertEquals(stamp(-10 * MINUTE, 0, LAPTOP), text("SELECT field_versions ->> 'title' FROM quests WHERE id = ?", quest));
        assertEquals(UploadStatus.IGNORED_STALE,
                upload(patch(quest, Map.of("title", "Neu"), Map.of("title", stamp(-10 * MINUTE, 0, LAPTOP)))).status());
    }

    @Test
    void haeltLoeschvermerkeAuchFuerKindzeilenUndStelltNurAusdruecklichWiederHer() throws SQLException {
        UUID quest = newId();
        UUID step = newId();
        upload(put("quests", quest, quest("Release 1.0"), stamp(-HOUR, 0, PHONE)));
        Map<String, Object> item = new HashMap<>();
        item.put("user_id", user.toString());
        item.put("quest_id", quest.toString());
        item.put("kind", "step");
        item.put("payload", Map.of("v", 1, "title", "Tests"));
        assertEquals(UploadStatus.APPLIED, upload(put("quest_items", step, item, stamp(-HOUR, 1, PHONE))).status());

        assertEquals(UploadStatus.APPLIED, upload(new UploadOperation(OpType.DELETE, "quests", quest, Map.of())).status());
        assertEquals(2, count("SELECT count(*) FROM tombstones WHERE row_id IN (?, ?)", quest, step));
        assertEquals(UploadStatus.IGNORED_DELETED,
                upload(put("quests", quest, quest("Release 1.0"), stamp(-30 * MINUTE, 0, LAPTOP))).status());
        assertEquals(0, count("SELECT count(*) FROM quests WHERE id = ?", quest));

        UploadResult restored = processor.restore(user, device,
                List.of(put("quests", quest, quest("Release 1.0"), stamp(0, 0, PHONE)))).getFirst();
        assertEquals(UploadStatus.APPLIED, restored.status());
        assertEquals(1, count("SELECT count(*) FROM quests WHERE id = ?", quest));
        assertEquals(1, count("SELECT count(*) FROM tombstones WHERE row_id IN (?, ?)", quest, step),
                "Der Schritt bleibt gelöscht, bis er selbst wiederhergestellt wird");
    }

    @Test
    void lehntVerletzteDatenbankregelnEinzelnAbOhneDenRestAufzuhalten() throws SQLException {
        Map<String, Object> wrongDay = quest("Arzttermin wegen Rückenschmerzen");
        wrongDay.put("due_on", "2026-12-10");
        wrongDay.put("due_at", "2026-12-09T17:00:00Z");
        wrongDay.put("due_tz", "Europe/Berlin");
        UUID rejected = newId();
        UUID accepted = newId();
        List<UploadResult> results = processor.process(user, device, List.of(
                put("quests", rejected, wrongDay, stamp(-MINUTE, 0, PHONE)),
                put("quests", accepted, quest("Push Day"), stamp(-MINUTE, 1, PHONE))));
        assertEquals(List.of(UploadStatus.REJECTED, UploadStatus.APPLIED),
                results.stream().map(UploadResult::status).toList());
        assertEquals("Prüfung nicht erfüllt: quests_due_zone", results.getFirst().reason());
        assertEquals(0, count("SELECT count(*) FROM quests WHERE id = ?", rejected));
        assertEquals(1, count("SELECT count(*) FROM quests WHERE id = ?", accepted));
        String stored = text("SELECT reason FROM upload_errors WHERE row_id = ?", rejected);
        assertEquals("Prüfung nicht erfüllt: quests_due_zone", stored);
        assertFalse(stored.contains("Rücken"), "Gründe enthalten keine Inhalte");
    }

    @Test
    void setztNurSpaltenAusDemSchemaEin() throws SQLException {
        UUID quest = newId();
        upload(put("quests", quest, quest("Push Day"), stamp(-HOUR, 0, PHONE)));
        Map<String, Object> injection = Map.of("title\" = 'x'; DROP TABLE quests; --", "x");
        UploadResult result = upload(patch(quest, injection, Map.of("*", stamp(-MINUTE, 0, PHONE))));
        assertEquals(UploadStatus.REJECTED, result.status());
        assertEquals("Unbekannte Spalte: quests.(ungültiger Name)", result.reason());
        assertEquals("Push Day", text("SELECT title FROM quests WHERE id = ?", quest));
    }

    @Test
    void zaehltEreignisseInDerDatenbankGenauEinmal() throws SQLException {
        UUID quest = newId();
        UUID first = newId();
        UUID second = newId();
        List<UploadResult> results = processor.process(user, device, List.of(
                completion(first, quest), completion(first, quest), completion(second, quest)));
        assertEquals(List.of(UploadStatus.APPLIED, UploadStatus.DUPLICATE, UploadStatus.DUPLICATE),
                results.stream().map(UploadResult::status).toList());
        assertEquals("Fachlicher Schlüssel bereits belegt", results.get(2).reason());
        assertEquals(1, count("SELECT count(*) FROM events WHERE user_id = ?", user));
    }

    @Test
    void sperrtDieZeileBeimLesenDerStempel() throws SQLException {
        UUID owner = newId();
        UUID quest = newId();
        try (Connection setup = database.connect()) {
            execute(setup, "INSERT INTO users (id) VALUES (?)", owner);
            execute(setup, "INSERT INTO quests (id, user_id, title, lens, payload, payload_version) "
                    + "VALUES (?, ?, 'Gesperrt', 'fitness', '{\"v\": 1}', 1)", quest, owner);
            setup.commit();
        }
        ConnectionSource source = () -> connection;
        new JdbcRowStore(source, SchemaCatalog.load(connection)).find("quests", quest);
        try (Connection other = database.connect(); Statement statement = other.createStatement()) {
            statement.execute("SET lock_timeout = '200ms'");
            SQLException blocked = assertThrows(SQLException.class,
                    () -> statement.executeQuery("SELECT 1 FROM quests WHERE id = '" + quest + "' FOR UPDATE"));
            assertEquals("55P03", blocked.getSQLState(), "Zweiter Zugriff wartet auf die Sperre");
            other.rollback();
        }
    }

    @Test
    void weistAbgemeldeteGeraeteAb() throws SQLException {
        execute(connection, "INSERT INTO device_sync_states (user_id, device_id, revoked_at, revoke_reason) "
                + "VALUES (?, ?, now(), 'removed')", user, device);
        UUID quest = newId();
        assertThrows(DeviceRevokedException.class,
                () -> processor.process(user, device, List.of(put("quests", quest, quest("Push Day"), stamp(0, 0, PHONE)))));
        assertEquals(0, count("SELECT count(*) FROM quests WHERE id = ?", quest));
    }

    @Test
    void korrigiertVorgehendeUhrenNachvollziehbarUndBeiWiederholungGleich() throws SQLException {
        UUID quest = newId();
        upload(put("quests", quest, quest("Push Day"), stamp(-HOUR, 0, PHONE)));
        UploadOperation ahead = patch(quest, Map.of("title", "Uhr geht vor"), Map.of("title", stamp(24 * HOUR, 0, PHONE)));
        UploadResult first = upload(ahead);
        assertTrue(first.reason().contains("Zeitstempel korrigiert"), first.reason());
        String corrected = new FieldStamp(NOW.toEpochMilli(), 0, PHONE).text();
        assertEquals(corrected, text("SELECT field_versions ->> 'title' FROM quests WHERE id = ?", quest));
        assertEquals(corrected, text("SELECT corrected_stamp FROM stamp_corrections WHERE row_id = ?", quest));
        assertEquals("Uhr geht vor", text("SELECT title FROM quests WHERE id = ?", quest), "Nur der Stempel ändert sich");

        upload(patch(quest, Map.of("title", "Später korrekt"), Map.of("title", stamp(2 * MINUTE, 0, LAPTOP))));
        processor = processorAt(Clock.fixed(NOW.plusSeconds(3_600), ZoneOffset.UTC));
        assertEquals(UploadStatus.IGNORED_STALE, upload(ahead).status(), "Die Wiederholung bekommt dieselbe Korrektur");
        assertEquals("Später korrekt", text("SELECT title FROM quests WHERE id = ?", quest));
        assertEquals(1, count("SELECT count(*) FROM stamp_corrections WHERE user_id = ?", user));
    }

    @Test
    void lehntAenderungenAbgemeldeterGeraeteAuchUnterNeuerIdAb() throws SQLException {
        UUID quest = newId();
        UUID newDevice = UUID.fromString(LAPTOP);
        processor.process(user, newDevice, List.of(put("quests", quest, quest("Push Day"), stamp(-HOUR, 0, LAPTOP))));
        execute(connection, "INSERT INTO device_sync_states (user_id, device_id, revoked_at, revoke_reason) "
                + "VALUES (?, ?, now(), 'inactive')", user, device);
        UploadResult old = processor.process(user, newDevice,
                List.of(patch(quest, Map.of("title", "Alte Queue"), Map.of("title", stamp(-MINUTE, 0, PHONE))))).getFirst();
        assertEquals(UploadStatus.REJECTED, old.status());
        assertEquals("Push Day", text("SELECT title FROM quests WHERE id = ?", quest));
    }

    @Test
    void sperrtKontenNachDerLoeschanfrage() throws SQLException {
        execute(connection, "UPDATE users SET status = 'deletion_requested', deletion_requested_at = now() WHERE id = ?", user);
        UUID quest = newId();
        assertThrows(AccountLockedException.class,
                () -> processor.process(user, device, List.of(put("quests", quest, quest("Push Day"), stamp(0, 0, PHONE)))));
        assertEquals(0, count("SELECT count(*) FROM quests WHERE id = ?", quest));
    }

    @Test
    void speichertErkenntnisseMitTagsUndVerknuepfungenUndLoeschtVerknuepfungenMit() throws SQLException {
        // Wissens-Lens (V4, ADR 0025): Eine Erkenntnis stützt eine Teilfrage; Verknüpfungen sind eigene Zeilen.
        UUID quest = newId();
        UUID subquestion = newId();
        UUID note = newId();
        UUID link = newId();
        UUID dangling = newId();
        Map<String, Object> research = quest("Weimar");
        research.put("lens", "knowledge");
        research.put("payload", Map.of("v", 1, "researchQuestion", "Warum scheiterte Weimar?"));
        upload(put("quests", quest, research, stamp(-HOUR, 0, PHONE)));
        Map<String, Object> item = new HashMap<>();
        item.put("user_id", user.toString());
        item.put("quest_id", quest.toString());
        item.put("kind", "subquestion");
        item.put("payload", Map.of("v", 2, "text", "Welche Rolle spielte Artikel 48?"));
        assertEquals(UploadStatus.APPLIED, upload(put("quest_items", subquestion, item, stamp(-HOUR, 1, PHONE))).status());
        Map<String, Object> insight = new HashMap<>();
        insight.put("user_id", user.toString());
        insight.put("quest_id", quest.toString());
        insight.put("body", "Artikel 48 erlaubte Notverordnungen.");
        insight.put("tags", List.of("Verfassung"));
        assertEquals(UploadStatus.APPLIED, upload(put("notes", note, insight, stamp(-HOUR, 2, PHONE))).status());
        assertEquals("[\"Verfassung\"]", text("SELECT tags::text FROM notes WHERE id = ?", note));

        Map<String, Object> supports = new HashMap<>();
        supports.put("user_id", user.toString());
        supports.put("note_id", note.toString());
        supports.put("target_item_id", subquestion.toString());
        assertEquals(UploadStatus.APPLIED, upload(put("note_links", link, supports, stamp(-HOUR, 3, PHONE))).status());
        Map<String, Object> nowhere = new HashMap<>();
        nowhere.put("user_id", user.toString());
        nowhere.put("note_id", note.toString());
        nowhere.put("target_note_id", newId().toString());
        UploadResult rejected = upload(put("note_links", dangling, nowhere, stamp(-HOUR, 4, PHONE)));
        assertEquals(UploadStatus.REJECTED, rejected.status());
        assertEquals("Verweis auf eine Zeile, die es nicht gibt: note_links_target_note_id_user_id_fkey", rejected.reason());

        assertEquals(UploadStatus.APPLIED, upload(new UploadOperation(OpType.DELETE, "notes", note, Map.of())).status());
        assertEquals(0, count("SELECT count(*) FROM note_links WHERE id = ?", link));
        assertEquals(1, count("SELECT count(*) FROM tombstones WHERE table_name = 'note_links' AND row_id = ?", link),
                "Die mitgelöschte Verknüpfung hinterlässt einen Löschvermerk");
        assertEquals(1, count("SELECT count(*) FROM quest_items WHERE id = ?", subquestion), "Die Teilfrage bleibt");
    }

    @Test
    void speichertVerspaeteteZeilenOhneGeloeschteMissionUndKampagne() throws SQLException {
        // ADR 0037, Punkt 11: Ohne Netz entstanden, nachdem ein anderes Gerät Mission und Kampagne gelöscht hat.
        UUID campaign = newId();
        UUID mission = newId();
        Map<String, Object> campaignData = new HashMap<>(Map.of("user_id", user.toString(), "title", "100 kg Bankdrücken", "stat", "FIT"));
        assertEquals(UploadStatus.APPLIED, upload(put("campaigns", campaign, campaignData, stamp(-HOUR, 0, PHONE))).status());
        Map<String, Object> missionData = new HashMap<>(Map.of("user_id", user.toString(), "campaign_id", campaign.toString(),
                "title", "Grundkraft", "status", "active"));
        assertEquals(UploadStatus.APPLIED, upload(put("missions", mission, missionData, stamp(-HOUR, 1, PHONE))).status());
        UUID kept = newId();
        Map<String, Object> keptData = quest("In der Mission");
        keptData.put("mission_id", mission.toString());
        assertEquals(UploadStatus.APPLIED, upload(put("quests", kept, keptData, stamp(-HOUR, 2, PHONE))).status());
        assertEquals(mission.toString(), text("SELECT mission_id::text FROM quests WHERE id = ?", kept));

        assertEquals(UploadStatus.APPLIED, upload(new UploadOperation(OpType.DELETE, "missions", mission, Map.of())).status());
        assertEquals(UploadStatus.APPLIED, upload(new UploadOperation(OpType.DELETE, "campaigns", campaign, Map.of())).status());
        // Die Datenbank leert die Zuordnung der vorhandenen Quest selbst (ON DELETE SET NULL).
        assertNull(text("SELECT mission_id::text FROM quests WHERE id = ?", kept));

        UUID late = newId();
        Map<String, Object> lateData = quest("Ohne Netz in der Mission angelegt");
        lateData.put("mission_id", mission.toString());
        UploadResult lateQuest = upload(put("quests", late, lateData, stamp(-MINUTE, 0, LAPTOP)));
        assertEquals(UploadStatus.APPLIED, lateQuest.status());
        assertTrue(lateQuest.reason().contains("mission_id"), lateQuest.reason());
        assertEquals("Ohne Netz in der Mission angelegt", text("SELECT title FROM quests WHERE id = ?", late));
        assertNull(text("SELECT mission_id::text FROM quests WHERE id = ?", late));

        UUID lateMission = newId();
        Map<String, Object> lateMissionData = new HashMap<>(Map.of("user_id", user.toString(), "campaign_id", campaign.toString(),
                "title", "Ohne Netz in der Kampagne angelegt", "status", "active"));
        assertEquals(UploadStatus.APPLIED, upload(put("missions", lateMission, lateMissionData, stamp(-MINUTE, 1, LAPTOP))).status());
        assertNull(text("SELECT campaign_id::text FROM missions WHERE id = ?", lateMission));

        // Die Mission eines anderen Kontos zählt wie eine fehlende; die Quest bleibt bei ihrem Konto.
        UUID other = newId();
        execute(connection, "INSERT INTO users (id) VALUES (?)", other);
        UUID foreign = newId();
        execute(connection, "INSERT INTO missions (id, user_id, title) VALUES (?, ?, 'Fremd')", foreign, other);
        UUID probe = newId();
        Map<String, Object> probeData = quest("Verweis auf ein fremdes Konto");
        probeData.put("mission_id", foreign.toString());
        assertEquals(UploadStatus.APPLIED, upload(put("quests", probe, probeData, stamp(-MINUTE, 2, LAPTOP))).status());
        assertNull(text("SELECT mission_id::text FROM quests WHERE id = ?", probe));
        assertEquals(0, count("SELECT count(*) FROM upload_errors WHERE user_id = ?", user));
    }

    @Test
    void kenntNurTabellenUndSpaltenDesSchemas() throws SQLException {
        SchemaCatalog catalog = SchemaCatalog.load(connection);
        assertTrue(catalog.hasTable("quests"));
        // Seit V3 gehören die Sprachtabellen dazu (ADR 0024); eine Tabelle, die es nicht gibt, bleibt unbekannt.
        assertTrue(catalog.hasTable("languages"));
        assertEquals(Optional.of("timestamptz"), catalog.typeOf("review_logs", "reviewed_at"));
        assertFalse(catalog.hasTable("gibt_es_nicht"));
        assertEquals(Optional.of("timestamptz"), catalog.typeOf("quests", "due_at"));
        assertEquals(Optional.of("jsonb"), catalog.typeOf("quests", "field_versions"));
        assertNull(catalog.typeOf("quests", "gibt_es_nicht").orElse(null));
    }

    private UploadResult upload(UploadOperation operation) {
        return processor.process(user, device, List.of(operation)).getFirst();
    }

    private UUID newId() {
        return Ids.newUuidV7(CLOCK.millis(), random);
    }

    private static String stamp(long offsetMs, int counter, String deviceId) {
        return new FieldStamp(NOW.toEpochMilli() + offsetMs, counter, deviceId).text();
    }

    private Map<String, Object> quest(String title) {
        Map<String, Object> data = new HashMap<>();
        data.put("user_id", user.toString());
        data.put("title", title);
        data.put("lens", "fitness");
        data.put("payload", Map.of("v", 1, "plannedDurationMinutes", 60));
        return data;
    }

    private static UploadOperation put(String table, UUID id, Map<String, Object> data, String stamp) {
        Map<String, Object> copy = new HashMap<>(data);
        copy.put("field_versions", Map.of("*", stamp));
        return new UploadOperation(OpType.PUT, table, id, copy);
    }

    private static UploadOperation patch(UUID id, Map<String, Object> fields, Map<String, String> versions) {
        Map<String, Object> copy = new HashMap<>(fields);
        copy.put("field_versions", versions);
        return new UploadOperation(OpType.PATCH, "quests", id, copy);
    }

    private UploadOperation completion(UUID eventId, UUID quest) {
        Map<String, Object> data = new HashMap<>();
        data.put("user_id", user.toString());
        data.put("type", "quest.completed");
        data.put("occurred_at", "2026-12-08T07:30:00+01:00");
        data.put("local_day", "2026-12-08");
        data.put("dedup_key", "quest.completed:" + quest + ":2026-12-08");
        data.put("payload", Map.of("v", 1, "questId", quest.toString(), "occurrence", "2026-12-08", "stat", "FIT",
                "effortMinutes", 45));
        return new UploadOperation(OpType.PUT, "events", eventId, data);
    }

    private String text(String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters); ResultSet rows = statement.executeQuery()) {
            return rows.next() ? rows.getString(1) : null;
        }
    }

    private long count(String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters); ResultSet rows = statement.executeQuery()) {
            rows.next();
            return rows.getLong(1);
        }
    }

    private static void execute(Connection target, String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(target, sql, parameters)) {
            statement.executeUpdate();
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
