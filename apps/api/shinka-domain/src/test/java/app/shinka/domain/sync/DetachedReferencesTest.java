package app.shinka.domain.sync;

import static app.shinka.domain.sync.QuestUploads.DAY;
import static app.shinka.domain.sync.QuestUploads.LAPTOP;
import static app.shinka.domain.sync.QuestUploads.MINUTE;
import static app.shinka.domain.sync.QuestUploads.NOW;
import static app.shinka.domain.sync.QuestUploads.PHONE;
import static app.shinka.domain.sync.QuestUploads.all;
import static app.shinka.domain.sync.QuestUploads.fields;
import static app.shinka.domain.sync.QuestUploads.newQuest;
import static app.shinka.domain.sync.QuestUploads.patch;
import static app.shinka.domain.sync.QuestUploads.put;
import static app.shinka.domain.sync.QuestUploads.stamp;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Verweise ins Leere (ADR 0037, Punkt 11): Die Mission einer Quest und die Kampagne einer Mission fallen beim
 * Hochladen auf {@code NULL}, wenn es das Ziel für das Konto nicht (mehr) gibt; die Zeile selbst bleibt.
 */
class DetachedReferencesTest {

    private final UUID user = UploadProcessorTest.uuidV7();
    private final UUID otherUser = UploadProcessorTest.uuidV7();
    private final UUID device = UploadProcessorTest.uuidV7();
    private final UUID campaign = UploadProcessorTest.uuidV7();
    private final UUID mission = UploadProcessorTest.uuidV7();
    private InMemoryStores stores;
    private UploadProcessor processor;

    /** Eine Kampagne mit einer Mission, beide seit einem Tag auf dem Server. */
    @BeforeEach
    void setUp() {
        stores = new InMemoryStores();
        processor = new UploadProcessor(stores.ports(), Clock.fixed(NOW, ZoneOffset.UTC));
        assertEquals(UploadStatus.APPLIED, upload(user, row(OpType.PUT, "campaigns", campaign,
                fields("user_id", user.toString(), "title", "100 kg Bankdrücken", "stat", "FIT"), stamp(-DAY, 0, PHONE))).status());
        assertEquals(UploadStatus.APPLIED, upload(user, row(OpType.PUT, "missions", mission,
                fields("user_id", user.toString(), "campaign_id", campaign.toString(), "title", "Grundkraft", "status", "active"),
                stamp(-DAY, 1, PHONE))).status());
    }

    private UploadResult upload(UUID owner, UploadOperation operation) {
        return processor.process(owner, device, List.of(operation)).getFirst();
    }

    private UploadResult restore(UUID owner, UploadOperation operation) {
        return processor.restore(owner, device, List.of(operation)).getFirst();
    }

    private static UploadOperation row(OpType op, String table, UUID id, Map<String, Object> data, String stamp) {
        Map<String, Object> copy = new HashMap<>(data);
        copy.put("field_versions", all(stamp));
        return new UploadOperation(op, table, id, copy);
    }

    private Map<String, Object> questIn(UUID missionId) {
        Map<String, Object> data = newQuest(user);
        data.put("mission_id", missionId.toString());
        return data;
    }

    private Object stored(String table, UUID id, String column) {
        return stores.row(table, id).data().get(column);
    }

    @Test
    void behaeltDieMissionWennEsSieGibt() {
        UUID quest = UploadProcessorTest.uuidV7();
        UploadResult result = upload(user, put(quest, questIn(mission), all(stamp(-MINUTE, 0, LAPTOP))));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertNull(result.reason());
        assertEquals(mission.toString(), stored("quests", quest, "mission_id"));
    }

    @Test
    void speichertEineQuestOhneMissionWennDieMissionGeloeschtIst() {
        assertEquals(UploadStatus.APPLIED, upload(user, new UploadOperation(OpType.DELETE, "missions", mission, Map.of())).status());
        UUID quest = UploadProcessorTest.uuidV7();
        UploadResult result = upload(user, put(quest, questIn(mission), all(stamp(-MINUTE, 0, LAPTOP))));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertTrue(result.reason().contains("mission_id"), result.reason());
        assertNull(stored("quests", quest, "mission_id"));
        assertEquals("Push Day", stored("quests", quest, "title"));
    }

    @Test
    void leertDieMissionEinerAenderungWennEsSieNichtGibt() {
        UUID quest = UploadProcessorTest.uuidV7();
        upload(user, put(quest, newQuest(user), all(stamp(-DAY, 2, PHONE))));
        UploadResult result = upload(user, patch(quest, fields("mission_id", UploadProcessorTest.uuidV7().toString()),
                Map.of("mission_id", stamp(-MINUTE, 0, LAPTOP))));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertNull(stored("quests", quest, "mission_id"));
    }

    @Test
    void verweistNieAufDieMissionEinesAnderenKontos() {
        UUID foreign = UploadProcessorTest.uuidV7();
        upload(otherUser, row(OpType.PUT, "missions", foreign,
                fields("user_id", otherUser.toString(), "title", "Fremd", "status", "active"), stamp(-DAY, 0, PHONE)));
        UUID quest = UploadProcessorTest.uuidV7();
        assertEquals(UploadStatus.APPLIED, upload(user, put(quest, questIn(foreign), all(stamp(-MINUTE, 0, LAPTOP)))).status());
        assertNull(stored("quests", quest, "mission_id"));
    }

    @Test
    void speichertEineMissionOhneKampagneWennDieKampagneGeloeschtIst() {
        assertEquals(UploadStatus.APPLIED, upload(user, new UploadOperation(OpType.DELETE, "campaigns", campaign, Map.of())).status());
        UUID late = UploadProcessorTest.uuidV7();
        UploadResult result = upload(user, row(OpType.PUT, "missions", late,
                fields("user_id", user.toString(), "campaign_id", campaign.toString(), "title", "Ohne Netz angelegt", "status", "active"),
                stamp(-MINUTE, 0, LAPTOP)));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertTrue(result.reason().contains("campaign_id"), result.reason());
        assertNull(stored("missions", late, "campaign_id"));
        assertEquals("Ohne Netz angelegt", stored("missions", late, "title"));
    }

    @Test
    void giltAuchBeimWiederherstellen() {
        UUID quest = UploadProcessorTest.uuidV7();
        upload(user, new UploadOperation(OpType.DELETE, "missions", mission, Map.of()));
        UploadResult result = restore(user, put(quest, questIn(mission), all(stamp(-MINUTE, 0, LAPTOP))));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertNull(stored("quests", quest, "mission_id"));
    }

    @Test
    void laesstAndereVerweiseUnberuehrt() {
        UUID missing = UploadProcessorTest.uuidV7();
        UUID item = UploadProcessorTest.uuidV7();
        Map<String, Object> data = fields("user_id", user.toString(), "quest_id", missing.toString(), "kind", "set",
                "position", 0, "done", false, "payload", Map.of("v", 1));
        upload(user, row(OpType.PUT, "quest_items", item, data, stamp(-MINUTE, 0, LAPTOP)));
        assertEquals(missing.toString(), stored("quest_items", item, "quest_id"));
    }

    @Test
    void laesstEinenWertOhneUuidStehen() {
        UUID quest = UploadProcessorTest.uuidV7();
        Map<String, Object> data = newQuest(user);
        data.put("mission_id", "keine-uuid");
        upload(user, put(quest, data, all(stamp(-MINUTE, 0, LAPTOP))));
        assertEquals("keine-uuid", stored("quests", quest, "mission_id"));
    }
}
