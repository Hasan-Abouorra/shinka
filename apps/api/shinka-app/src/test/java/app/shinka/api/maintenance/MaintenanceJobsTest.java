package app.shinka.api.maintenance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.ApiTestSupport;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Die Wartungsaufgaben gegen PostgreSQL (E13, ADR 0015). */
class MaintenanceJobsTest extends ApiTestSupport {

    @Autowired
    private MaintenanceJobs maintenance;

    @Test
    void mustertAusWarntUndRaeumtVermerkeAuf() {
        String login = token(newSubject());
        UUID userId = signIn(login);
        UUID lost = UUID.randomUUID();
        UUID quiet = UUID.randomUUID();
        UUID active = UUID.randomUUID();
        for (UUID device : new UUID[] {lost, quiet, active}) {
            syncToken(login, device, 0).expect(200);
        }
        execute("UPDATE device_sync_states SET last_seen_at = now() - interval '190 days' WHERE device_id = ?", lost);
        execute("UPDATE device_sync_states SET last_seen_at = now() - interval '160 days' WHERE device_id = ?", quiet);
        UUID quest = newUuidV7();
        upload("/v1/sync/upload", login, active, java.util.List.of(putQuest(quest, "Alt", active))).expect(200);
        upload("/v1/sync/upload", login, active, java.util.List.of(deleteQuest(quest))).expect(200);
        execute("UPDATE tombstones SET deleted_at = now() - interval '40 days' WHERE row_id = ?", quest);
        syncToken(login, active, 0).expect(200);
        syncToken(login, quiet, 0).expect(200);
        execute("UPDATE device_sync_states SET last_seen_at = now() - interval '160 days' WHERE device_id = ?", quiet);

        MaintenanceJobs.Report report = maintenance.runAll();
        assertNotNull(report.retiredDevices(), "Keine andere Instanz hielt die Sperre");
        assertTrue(report.retiredDevices() >= 1);
        assertTrue(report.warnedDevices() >= 1);
        assertTrue(report.purgedTombstones() >= 1, "Alle aktiven Geräte haben nach der Löschung eine leere Queue gemeldet");

        assertEquals("inactive", text("SELECT revoke_reason FROM device_sync_states WHERE device_id = ?", lost));
        assertEquals(1, count("SELECT count(*) FROM device_sync_states WHERE device_id = ? AND expiry_warned_at IS NOT NULL",
                quiet));
        assertEquals(0, count("SELECT count(*) FROM tombstones WHERE row_id = ?", quest));
        Map<?, ?> warned = get("/v1/devices", login).expect(200).jsonList().stream()
                .map(device -> (Map<?, ?>) device)
                .filter(device -> quiet.toString().equals(device.get("deviceId")))
                .findFirst().orElseThrow();
        assertEquals("EXPIRING", warned.get("state"), "Die Geräteverwaltung zeigt die Warnung");
        assertEquals(1, count("SELECT count(*) FROM users WHERE id = ?", userId), "Aktive Konten bleiben");
    }
}
