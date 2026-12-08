package app.shinka.domain.sync;

import static app.shinka.domain.sync.QuestUploads.DAY;
import static app.shinka.domain.sync.QuestUploads.LAPTOP;
import static app.shinka.domain.sync.QuestUploads.MINUTE;
import static app.shinka.domain.sync.QuestUploads.NOW;
import static app.shinka.domain.sync.QuestUploads.PHONE;
import static app.shinka.domain.sync.QuestUploads.all;
import static app.shinka.domain.sync.QuestUploads.delete;
import static app.shinka.domain.sync.QuestUploads.fields;
import static app.shinka.domain.sync.QuestUploads.newQuest;
import static app.shinka.domain.sync.QuestUploads.patch;
import static app.shinka.domain.sync.QuestUploads.put;
import static app.shinka.domain.sync.QuestUploads.stamp;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Löschvermerke auf dem Server und ausdrückliche Wiederherstellung (E13, ADR 0015). */
class TombstoneTest {

    private final UUID user = UploadProcessorTest.uuidV7();
    private final UUID otherUser = UploadProcessorTest.uuidV7();
    private final UUID device = UploadProcessorTest.uuidV7();
    private final UUID quest = UploadProcessorTest.uuidV7();
    private InMemoryStores stores;
    private UploadProcessor processor;

    /** Die Quest entsteht vor einem Tag auf dem Telefon und wird gerade gelöscht. */
    @BeforeEach
    void setUp() {
        stores = new InMemoryStores();
        processor = new UploadProcessor(stores, stores, stores, stores, stores, stores, OperationBoundary.DIRECT,
                Clock.fixed(NOW, ZoneOffset.UTC));
        upload(user, put(quest, newQuest(user), all(stamp(-DAY, 0, PHONE))));
        assertEquals(UploadStatus.APPLIED, upload(user, delete(quest)).status());
    }

    private UploadResult upload(UUID owner, UploadOperation operation) {
        return processor.process(owner, device, List.of(operation)).getFirst();
    }

    private UploadResult restore(UUID owner, UploadOperation operation) {
        return processor.restore(owner, device, List.of(operation)).getFirst();
    }

    @Test
    void verhindertDassEinVerspaeteterUploadDieZeileZurueckbringt() {
        UploadResult latePut = upload(user, put(quest, newQuest(user), all(stamp(-MINUTE, 0, LAPTOP))));
        UploadResult latePatch = upload(user, patch(quest, fields("title", "Noch offline geändert"),
                Map.of("title", stamp(MINUTE, 0, LAPTOP))));
        assertEquals(UploadStatus.IGNORED_DELETED, latePut.status());
        assertEquals(UploadStatus.IGNORED_DELETED, latePatch.status());
        assertNull(stores.row("quests", quest));
        assertEquals(Optional.of(user), stores.ownerOf("quests", quest));
    }

    @Test
    void loeschtIdempotent() {
        assertEquals(UploadStatus.APPLIED, upload(user, delete(quest)).status());
        assertEquals(1, stores.tombstones.size());
    }

    @Test
    void legtFuerUnbekannteZeilenKeinenVermerkAn() {
        assertEquals(UploadStatus.APPLIED, upload(user, delete(UploadProcessorTest.uuidV7())).status());
        assertEquals(1, stores.tombstones.size());
    }

    @Test
    void stelltNurAufAusdruecklichenWunschWiederHer() {
        Map<String, Object> data = newQuest(user);
        data.put("title", "Wiederhergestellt");
        UploadResult restored = restore(user, put(quest, data, all(stamp(0, 0, PHONE))));
        assertEquals(UploadStatus.APPLIED, restored.status());
        assertEquals("Wiederhergestellt", stores.row("quests", quest).data().get("title"));
        assertTrue(stores.ownerOf("quests", quest).isEmpty());

        UploadResult change = upload(user, patch(quest, fields("title", "Danach geändert"),
                Map.of("title", stamp(MINUTE, 0, PHONE))));
        assertEquals(UploadStatus.APPLIED, change.status());
    }

    @Test
    void stelltNurGeloeschteZeilenWiederHer() {
        UUID existing = UploadProcessorTest.uuidV7();
        upload(user, put(existing, newQuest(user), all(stamp(-MINUTE, 0, PHONE))));
        Map<String, Object> data = newQuest(user);
        data.put("title", "Überschrieben");
        UploadResult result = restore(user, put(existing, data, all(stamp(0, 0, PHONE))));
        assertEquals(UploadStatus.REJECTED, result.status());
        assertEquals("Push Day", stores.row("quests", existing).data().get("title"));
    }

    @Test
    void stelltNurMitPutAufEinfachenTabellenWiederHer() {
        UploadResult withPatch = restore(user, patch(quest, fields("title", "x"), Map.of("title", stamp(0, 0, PHONE))));
        UploadResult withEvent = restore(user, new UploadOperation(OpType.PUT, "events", UploadProcessorTest.uuidV7(), Map.of()));
        assertEquals(UploadStatus.REJECTED, withPatch.status());
        assertEquals(UploadStatus.REJECTED, withEvent.status());
        assertNotNull(stores.ownerOf("quests", quest).orElse(null));
    }

    @Test
    void schuetztLoeschvermerkeAndererKonten() {
        UploadResult put = upload(otherUser, put(quest, newQuest(otherUser), all(stamp(0, 0, LAPTOP))));
        UploadResult restored = restore(otherUser, put(quest, newQuest(otherUser), all(stamp(0, 0, LAPTOP))));
        assertEquals(UploadStatus.REJECTED, put.status());
        assertEquals(UploadStatus.REJECTED, restored.status());
        assertEquals(Optional.of(user), stores.ownerOf("quests", quest));
    }

    @Test
    void weistAbgemeldeteGeraeteAb() {
        stores.revokedDevices.add(device);
        UploadOperation change = put(UploadProcessorTest.uuidV7(), newQuest(user), all(stamp(0, 0, PHONE)));
        assertThrows(DeviceRevokedException.class, () -> processor.process(user, device, List.of(change)));
        assertThrows(DeviceRevokedException.class,
                () -> processor.restore(user, device, List.of(put(quest, newQuest(user), all(stamp(0, 0, PHONE))))));
        assertNull(stores.row("quests", change.id()));
        assertEquals(Optional.of(user), stores.ownerOf("quests", quest));
    }
}
