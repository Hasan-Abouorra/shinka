package app.shinka.api.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.ApiTestSupport;
import app.shinka.api.IntegrationDatabase;
import app.shinka.api.maintenance.MaintenanceJobs;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/**
 * Gescheiterte Kontolöschungen von der Anfrage über HTTP bis zum Wartungslauf, mit der echten Anwendung und
 * PostgreSQL (ADR 0017): Ausfall des Anmeldedienstes, ein Fehler in PostgreSQL nach der Löschung beim
 * Anmeldedienst und eine zweite Instanz, die dasselbe Konto gerade löscht und dabei abbricht. Geprüft werden
 * auch die Zeilen im Protokoll, denn über sie fallen hängende Löschungen im Betrieb auf.
 */
@ExtendWith(OutputCaptureExtension.class)
class AccountDeletionRetryTest extends ApiTestSupport {

    @Autowired
    private MaintenanceJobs maintenance;

    @Test
    void wiederholtEineAmAnmeldedienstGescheiterteLoeschungBisAllesGeloeschtIst(CapturedOutput output) {
        String subject = newSubject();
        String login = token(subject);
        UUID userId = signIn(login);
        fillThroughApi(login);

        Map<String, Object> deletion;
        PROVIDER.unavailable(true);
        try {
            deletion = delete("/v1/account", login).expect(202).json();
        } finally {
            PROVIDER.unavailable(false);
        }
        assertEquals("deletion_requested", deletion.get("status"));
        assertEquals("deletion_requested", text("SELECT status FROM users WHERE id = ?", userId), "Das Konto bleibt gesperrt");
        assertEquals("/probleme/konto-gesperrt", get("/v1/devices", login).expect(403).json().get("type"));
        assertEquals(1, count("SELECT purge_attempts FROM users WHERE id = ?", userId), "Der Fehlversuch ist am Konto gezählt");
        assertEquals(1, count("SELECT count(*) FROM users WHERE id = ? AND last_purge_failure_at IS NOT NULL", userId));
        assertTrue(output.getOut().contains("Anmeldedienst hat nicht gelöscht, neuer Versuch mit der Wartungsaufgabe: "
                + userId), "… und protokolliert");
        assertFalse(PROVIDER.wasDeleted(subject));
        assertEquals(1, PROVIDER.deleteCalls(subject));

        MaintenanceJobs.Report report = maintenance.runAll();
        assertTrue(report.accounts().purged() >= 1, "Der Wartungslauf greift die offene Löschung auf");
        assertTrue(PROVIDER.wasDeleted(subject), "Bei Supabase gelöscht");
        assertEquals(2, PROVIDER.deleteCalls(subject));
        assertAllDataGone(userId);
        assertEquals(1, occurrences(output.getOut(), "Löschquittung: Konto " + userId));

        int seen = output.getOut().length();
        maintenance.runAll();
        assertEquals(2, PROVIDER.deleteCalls(subject), "Ein weiterer Lauf löscht nichts doppelt");
        assertFalse(output.getOut().substring(seen).contains(userId.toString()),
                "… und meldet zu diesem Konto weder Fehler noch eine zweite Quittung");
        delete("/v1/account", login).expect(404);
    }

    @Test
    void loestEineNachDerLoeschungBeimAnmeldedienstGescheiterteTransaktionBeimNaechstenLaufAuf(CapturedOutput output) {
        String subject = newSubject();
        String login = token(subject);
        UUID userId = signIn(login);
        fillThroughApi(login);
        String trigger = "test_fail_purge_" + userId.toString().replace("-", "");
        execute("CREATE FUNCTION " + trigger + "() RETURNS trigger LANGUAGE plpgsql AS "
                + "$$ BEGIN RAISE EXCEPTION 'Testfehler beim Löschen'; END; $$");
        execute("CREATE TRIGGER " + trigger + " BEFORE DELETE ON users FOR EACH ROW WHEN (OLD.id = '" + userId
                + "'::uuid) EXECUTE FUNCTION " + trigger + "()");
        try {
            Map<String, Object> deletion = delete("/v1/account", login).expect(202).json();
            assertEquals("deletion_requested", deletion.get("status"));
            assertTrue(PROVIDER.wasDeleted(subject), "Supabase hat gelöscht, die Transaktion in PostgreSQL ist gescheitert");
            assertEquals("deletion_requested", text("SELECT status FROM users WHERE id = ?", userId));
            assertEquals(1, count("SELECT count(*) FROM identities WHERE subject = ?", subject),
                    "Die Transaktion ist vollständig zurückgerollt");
            assertEquals(1, count("SELECT purge_attempts FROM users WHERE id = ?", userId));
            assertTrue(output.getOut().contains("Kontolöschung gescheitert (PersistenceException), neuer Versuch mit der "
                    + "Wartungsaufgabe: " + userId));
            assertEquals("/probleme/konto-gesperrt", get("/v1/devices", login).expect(403).json().get("type"),
                    "Auch in diesem Zustand bleibt das Konto gesperrt");
        } finally {
            execute("DROP TRIGGER IF EXISTS " + trigger + " ON users");
            execute("DROP FUNCTION IF EXISTS " + trigger + "()");
        }

        maintenance.runAll();
        assertEquals(2, PROVIDER.deleteCalls(subject), "Supabase kennt die Identität nicht mehr; das gilt als gelöscht");
        assertAllDataGone(userId);
        assertEquals(1, occurrences(output.getOut(), "Löschquittung: Konto " + userId));
        maintenance.runAll();
        assertEquals(2, PROVIDER.deleteCalls(subject), "Nichts doppelt");
        assertEquals(1, occurrences(output.getOut(), "Löschquittung: Konto " + userId));
    }

    @Test
    void ueberspringtEinKontoDasEineAndereInstanzGeradeLoeschtUndVerliertEsBeiDerenAbbruchNicht() throws SQLException {
        String subject = newSubject();
        String login = token(subject);
        UUID userId = signIn(login);
        PROVIDER.unavailable(true);
        try {
            delete("/v1/account", login).expect(202);
        } finally {
            PROVIDER.unavailable(false);
        }
        IntegrationDatabase database = IntegrationDatabase.get().orElseThrow();
        try (Connection otherInstance = DriverManager.getConnection(database.jdbcUrl(), database.user(), database.password())) {
            otherInstance.setAutoCommit(false);
            try (PreparedStatement claim = otherInstance.prepareStatement(
                    "SELECT 1 FROM users WHERE id = ? AND status = 'deletion_requested' FOR UPDATE SKIP LOCKED")) {
                claim.setObject(1, userId);
                try (ResultSet rows = claim.executeQuery()) {
                    assertTrue(rows.next(), "Die andere Instanz hat das Konto reserviert");
                }
            }
            MaintenanceJobs.Report report = assertTimeoutPreemptively(Duration.ofSeconds(20), maintenance::runAll,
                    "Der Lauf wartet nicht auf die andere Instanz");
            assertTrue(report.accounts().inProgress() >= 1);
            assertEquals(1, PROVIDER.deleteCalls(subject), "Kein zweiter Aufruf beim Anmeldedienst");
            assertEquals(1, count("SELECT count(*) FROM users WHERE id = ?", userId));
            // Ende des Blocks: Die andere Instanz bricht ab, die Verbindung schließt ohne Bestätigung.
        }

        maintenance.runAll();
        assertTrue(PROVIDER.wasDeleted(subject), "Die Löschung ging beim Abbruch nicht verloren");
        assertEquals(2, PROVIDER.deleteCalls(subject));
        assertAllDataGone(userId);
    }

    /** Gerät, Quest und Löschvermerk über die API, damit die Löschung mehrere Tabellen erfassen muss. */
    private void fillThroughApi(String login) {
        UUID phone = UUID.randomUUID();
        syncToken(login, phone, 0).expect(200);
        UUID gone = newUuidV7();
        upload("/v1/sync/upload", login, phone, List.of(putQuest(newUuidV7(), "Laufen", phone), putQuest(gone, "Weg", phone)))
                .expect(200);
        upload("/v1/sync/upload", login, phone, List.of(deleteQuest(gone))).expect(200);
    }

    private static int occurrences(String text, String part) {
        int found = 0;
        for (int index = text.indexOf(part); index >= 0; index = text.indexOf(part, index + part.length())) {
            found++;
        }
        return found;
    }
}
