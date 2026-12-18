package app.shinka.domain.sync;

import static app.shinka.domain.sync.QuestUploads.DAY;
import static app.shinka.domain.sync.QuestUploads.LAPTOP;
import static app.shinka.domain.sync.QuestUploads.MINUTE;
import static app.shinka.domain.sync.QuestUploads.NOW;
import static app.shinka.domain.sync.QuestUploads.PHONE;
import static app.shinka.domain.sync.QuestUploads.TABLET;
import static app.shinka.domain.sync.QuestUploads.all;
import static app.shinka.domain.sync.QuestUploads.delete;
import static app.shinka.domain.sync.QuestUploads.fields;
import static app.shinka.domain.sync.QuestUploads.newQuest;
import static app.shinka.domain.sync.QuestUploads.patch;
import static app.shinka.domain.sync.QuestUploads.put;
import static app.shinka.domain.sync.QuestUploads.stamp;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Ein Gerät, das nach 180 Tagen ausgemustert wurde, kommt mit neuer Geräte-ID zurück (E13-Auflage).
 * Das alte Telefon ist abgemeldet, das Tablet ist seine neue Generation.
 */
class DeviceGenerationTest {

    private final UUID user = UploadProcessorTest.uuidV7();
    private final UUID quest = UploadProcessorTest.uuidV7();
    private final UUID oldPhone = UUID.fromString(PHONE);
    private final UUID newPhone = UUID.fromString(TABLET);
    private InMemoryStores stores;
    private UploadProcessor processor;

    @BeforeEach
    void setUp() {
        stores = new InMemoryStores();
        processor = new UploadProcessor(stores.ports(), Clock.fixed(NOW, ZoneOffset.UTC));
        processor.process(user, UUID.fromString(LAPTOP), List.of(put(quest, newQuest(user), all(stamp(-DAY, 0, LAPTOP)))));
        stores.revokedDevices.add(oldPhone);
    }

    private UploadResult fromNewPhone(UploadOperation operation) {
        return processor.process(user, newPhone, List.of(operation)).getFirst();
    }

    @Test
    void lehntDieAlteGeraeteIdGanzAb() {
        UploadOperation change = patch(quest, fields("title", "Alt"), Map.of("title", stamp(-MINUTE, 0, PHONE)));
        assertThrows(DeviceRevokedException.class, () -> processor.process(user, oldPhone, List.of(change)));
        assertEquals("Push Day", stores.row("quests", quest).data().get("title"));
    }

    @Test
    void lehntAenderungenDerAltenGenerationAuchUnterNeuerIdAb() {
        UploadResult result = fromNewPhone(patch(quest, fields("title", "Aus der alten Queue"),
                Map.of("title", stamp(-MINUTE, 0, PHONE))));
        assertEquals(UploadStatus.REJECTED, result.status());
        assertTrue(result.reason().contains("abgemeldeten Gerät"), result.reason());
        assertEquals("Push Day", stores.row("quests", quest).data().get("title"));
        assertEquals(1, stores.errors.size(), "Die Änderung bleibt in den abgelehnten Operationen sichtbar");
    }

    @Test
    void bringtGeloeschteOderNieUebertrageneZeilenDerAltenGenerationNichtZurueck() {
        fromNewPhone(delete(quest));
        UploadResult deleted = fromNewPhone(put(quest, newQuest(user), all(stamp(-MINUTE, 0, PHONE))));
        UUID neverUploaded = UploadProcessorTest.uuidV7();
        UploadResult unknown = fromNewPhone(put(neverUploaded, newQuest(user), all(stamp(-MINUTE, 0, PHONE))));
        assertEquals(UploadStatus.IGNORED_DELETED, deleted.status());
        assertEquals(UploadStatus.REJECTED, unknown.status());
        assertNull(stores.row("quests", quest));
        assertNull(stores.row("quests", neverUploaded));
    }

    @Test
    void laesstVeralteteStempelDerAltenGenerationOhneFehlerDurch() {
        UploadResult stale = fromNewPhone(patch(quest, fields("title", "Push Day"), Map.of("title", stamp(-DAY, 0, PHONE))));
        assertEquals(UploadStatus.IGNORED_STALE, stale.status());
        assertTrue(stores.errors.isEmpty(), "Was ohnehin nichts ändert, ist kein Fehler");
    }

    @Test
    void nimmtNeuErfassteAenderungenNachDemNeuabgleichAn() {
        UploadResult result = fromNewPhone(patch(quest, fields("title", "Neu erfasst"), Map.of("title", stamp(-MINUTE, 0, TABLET))));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertEquals("Neu erfasst", stores.row("quests", quest).data().get("title"));
    }
}
