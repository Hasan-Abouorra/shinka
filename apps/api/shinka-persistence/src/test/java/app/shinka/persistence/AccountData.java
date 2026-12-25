package app.shinka.persistence;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;

/** Testdaten und Abfragen für Konten, geteilt von den Tests gegen PostgreSQL. */
final class AccountData {

    private AccountData() {
    }

    /** Je Tabelle mit {@code user_id} mindestens eine Zeile, auch Vermerke, Korrekturen und Fehler. */
    static void fillEveryTable(Connection connection, UUID user, Supplier<UUID> ids) throws SQLException {
        UUID campaign = ids.get();
        UUID mission = ids.get();
        UUID quest = ids.get();
        UUID gone = ids.get();
        UUID device = ids.get();
        execute(connection, "INSERT INTO profiles (id, user_id) VALUES (?, ?)", user, user);
        execute(connection, "INSERT INTO devices (id, user_id, platform) VALUES (?, ?, 'ios')", device, user);
        execute(connection, "INSERT INTO campaigns (id, user_id, title, stat) VALUES (?, ?, 'Marathon', 'FIT')", campaign, user);
        execute(connection, "INSERT INTO missions (id, user_id, campaign_id, title) VALUES (?, ?, ?, 'Grundlage')",
                mission, user, campaign);
        execute(connection, "INSERT INTO quests (id, user_id, mission_id, title, lens, payload, payload_version) "
                + "VALUES (?, ?, ?, 'Lauf', 'fitness', '{\"v\": 1}', 1)", quest, user, mission);
        execute(connection, "INSERT INTO quest_items (id, user_id, quest_id, kind, payload, payload_version) "
                + "VALUES (?, ?, ?, 'step', '{\"v\": 1, \"title\": \"Dehnen\"}', 1)", ids.get(), user, quest);
        execute(connection, "INSERT INTO notes (id, user_id, quest_id, body) VALUES (?, ?, ?, 'Notiz')", ids.get(), user, quest);
        execute(connection, "INSERT INTO events (id, user_id, type, occurred_at, local_day, payload) "
                + "VALUES (?, ?, 'focus.session_completed', now(), current_date, '{\"v\": 1}')", ids.get(), user);
        execute(connection, "INSERT INTO upload_errors (id, user_id, op_type, table_name, row_id, reason) "
                + "VALUES (?, ?, 'PUT', 'quests', ?, 'Prüfung nicht erfüllt')", ids.get(), user, ids.get());
        execute(connection, "INSERT INTO quests (id, user_id, title, lens, payload, payload_version) "
                + "VALUES (?, ?, 'Weg', 'fitness', '{\"v\": 1}', 1)", gone, user);
        execute(connection, "DELETE FROM quests WHERE id = ?", gone);
        execute(connection, "SELECT touch_device(?, ?, 0)", user, device);
        execute(connection, "INSERT INTO stamp_corrections (user_id, original_stamp, table_name, row_id, device_id, "
                + "corrected_stamp) VALUES (?, 'vorher', 'quests', ?, ?, 'nachher')", user, quest, device);
        // Anpassungs-Log (V7, ADR 0033).
        execute(connection, "INSERT INTO adaptations (id, user_id, rule, target, title, reason, change) VALUES (?, ?, "
                + "'quest.recurring_pattern', ?, 'Jede Woche', 'In drei von vier Wochen neu angelegt.', '{\"table\": \"quests\"}')",
                ids.get(), user, quest);
        fillLanguageTables(connection, user, ids);
        fillKnowledgeTables(connection, user, ids);
    }

    /** Wissens-Lens (V4): Erkenntnis mit Tags, verknüpft mit einer Teilfrage. */
    static void fillKnowledgeTables(Connection connection, UUID user, Supplier<UUID> ids) throws SQLException {
        UUID quest = ids.get();
        UUID subquestion = ids.get();
        UUID note = ids.get();
        execute(connection, "INSERT INTO quests (id, user_id, title, lens, payload, payload_version) "
                + "VALUES (?, ?, 'Weimar', 'knowledge', '{\"v\": 1}', 1)", quest, user);
        execute(connection, "INSERT INTO quest_items (id, user_id, quest_id, kind, payload, payload_version) "
                + "VALUES (?, ?, ?, 'subquestion', '{\"v\": 2, \"text\": \"Welche Rolle spielte Artikel 48?\"}', 2)",
                subquestion, user, quest);
        execute(connection, "INSERT INTO notes (id, user_id, quest_id, body, tags) "
                + "VALUES (?, ?, ?, 'Artikel 48 erlaubte Notverordnungen.', '[\"Verfassung\"]')", note, user, quest);
        execute(connection, "INSERT INTO note_links (id, user_id, note_id, target_item_id) VALUES (?, ?, ?, ?)",
                ids.get(), user, note, subquestion);
    }

    /** Sprachmodul (V3): Sprache mit Vorlage, Eintrag, Karte und Bewertung. */
    static void fillLanguageTables(Connection connection, UUID user, Supplier<UUID> ids) throws SQLException {
        UUID language = ids.get();
        UUID template = ids.get();
        UUID entry = ids.get();
        UUID card = ids.get();
        execute(connection, "INSERT INTO languages (id, user_id, name, code) VALUES (?, ?, 'Spanisch', 'es')", language, user);
        execute(connection, "INSERT INTO vocab_templates (id, user_id, language_id, payload, payload_version) "
                + "VALUES (?, ?, ?, '{\"v\": 1, \"fields\": [{\"key\": \"word\", \"label\": \"Wort\", "
                + "\"required\": true, \"script\": \"target\"}, {\"key\": \"meaning\", \"label\": \"Bedeutung\", "
                + "\"required\": true, \"script\": \"base\"}]}', 1)", template, user, language);
        execute(connection, "INSERT INTO vocab_entries (id, user_id, language_id, template_id, payload, payload_version, tags) "
                + "VALUES (?, ?, ?, ?, '{\"v\": 1, \"fields\": [{\"key\": \"word\", \"value\": \"beber\"}, "
                + "{\"key\": \"meaning\", \"value\": \"trinken\"}]}', 1, '[\"Essen\"]')", entry, user, language, template);
        execute(connection, "INSERT INTO cards (id, user_id, entry_id, direction) VALUES (?, ?, ?, 'forward')", card, user, entry);
        execute(connection, "INSERT INTO review_logs (id, user_id, card_id, rating, method, reviewed_at, local_day) "
                + "VALUES (?, ?, ?, 3, 'flashcard', now(), current_date)", ids.get(), user, card);
    }

    /** Alle Tabellen mit {@code user_id} im Schema der Verbindung. */
    static List<String> userTables(Connection connection) throws SQLException {
        List<String> tables = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement("SELECT table_name FROM information_schema.columns "
                + "WHERE table_schema = current_schema() AND column_name = 'user_id' ORDER BY table_name");
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                tables.add(rows.getString(1));
            }
        }
        return tables;
    }

    /** Zeilen des Kontos über alle Tabellen mit {@code user_id} und in {@code users}. */
    static long rowsOf(Connection connection, UUID user) throws SQLException {
        long rows = count(connection, "SELECT count(*) FROM users WHERE id = ?", user);
        for (String table : userTables(connection)) {
            rows += count(connection, "SELECT count(*) FROM " + table + " WHERE user_id = ?", user);
        }
        return rows;
    }

    static long count(Connection connection, String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters); ResultSet rows = statement.executeQuery()) {
            rows.next();
            return rows.getLong(1);
        }
    }

    static String text(Connection connection, String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters); ResultSet rows = statement.executeQuery()) {
            return rows.next() ? rows.getString(1) : null;
        }
    }

    static void execute(Connection connection, String sql, Object... parameters) throws SQLException {
        try (PreparedStatement statement = prepare(connection, sql, parameters)) {
            statement.execute();
        }
    }

    private static PreparedStatement prepare(Connection connection, String sql, Object... parameters) throws SQLException {
        PreparedStatement statement = connection.prepareStatement(sql);
        for (int index = 0; index < parameters.length; index++) {
            statement.setObject(index + 1, parameters[index]);
        }
        return statement;
    }
}
