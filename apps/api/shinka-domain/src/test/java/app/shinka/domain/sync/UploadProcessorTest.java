package app.shinka.domain.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class UploadProcessorTest {

    private static final AtomicLong SEQUENCE = new AtomicLong(1);

    static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-08T17:00:00Z"), ZoneOffset.UTC);

    private final UUID user = uuidV7();
    private final UUID otherUser = uuidV7();
    private final UUID device = uuidV7();
    private long stampSequence;
    private InMemoryStores stores;
    private UploadProcessor processor;

    @BeforeEach
    void setUp() {
        stores = new InMemoryStores();
        processor = new UploadProcessor(stores.ports(), CLOCK);
    }

    /** Baut eine gültige UUIDv7 mit fortlaufendem Zeitstempel. */
    static UUID uuidV7() {
        long millis = 1_765_177_200_000L + SEQUENCE.getAndIncrement();
        long most = (millis << 16) | 0x7000L | (SEQUENCE.get() & 0x0FFFL);
        long least = 0x8000_0000_0000_0000L | (SEQUENCE.get() * 7919L & 0x3FFF_FFFF_FFFF_FFFFL);
        return new UUID(most, least);
    }

    private UploadResult one(UploadOperation operation) {
        return processor.process(user, device, List.of(operation)).getFirst();
    }

    private UploadOperation put(String table, UUID id, Map<String, Object> data) {
        return stamped(OpType.PUT, table, id, data);
    }

    private UploadOperation patch(String table, UUID id, Map<String, Object> data) {
        return stamped(OpType.PATCH, table, id, data);
    }

    /** Tabellen mit einfachen Feldern brauchen Stempel (E9); jeder neue ist jünger als der vorige. */
    private UploadOperation stamped(OpType op, String table, UUID id, Map<String, Object> data) {
        Map<String, Object> copy = new HashMap<>(data);
        if (SyncTables.policyOf(table).orElse(null) == SyncPolicy.FIELDS_LWW) {
            FieldStamp stamp = new FieldStamp(CLOCK.millis() - 60_000 + stampSequence++, 0, device.toString());
            copy.put("field_versions", Map.of(FieldGroups.ROW_KEY, stamp.text()));
        }
        return new UploadOperation(op, table, id, copy);
    }

    private Map<String, Object> completion(UUID questId, String occurrence) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("v", 1);
        payload.put("questId", questId.toString());
        payload.put("occurrence", occurrence);
        payload.put("stat", "FIT");
        payload.put("effortMinutes", 45);
        Map<String, Object> data = new HashMap<>();
        data.put("user_id", user.toString());
        data.put("type", "quest.completed");
        data.put("occurred_at", "2026-12-08T07:30:00+01:00");
        data.put("local_day", "2026-12-08");
        data.put("dedup_key", "quest.completed:" + questId + ":" + occurrence);
        data.put("payload", payload);
        return data;
    }

    private Map<String, Object> fitnessQuest() {
        Map<String, Object> data = new HashMap<>();
        data.put("user_id", user.toString());
        data.put("title", "Push Day");
        data.put("lens", "fitness");
        data.put("payload", Map.of("v", 1, "plannedDurationMinutes", 60));
        return data;
    }

    @Test
    void uebernimmtEineNeueQuest() {
        UploadResult result = one(put("quests", uuidV7(), fitnessQuest()));
        assertEquals(UploadStatus.APPLIED, result.status());
        assertEquals(1, stores.rows.get("quests").size());
    }

    @Test
    void zaehltEinMehrfachHochgeladenesEreignisGenauEinmal() {
        UploadOperation event = put("events", uuidV7(), completion(uuidV7(), "once"));
        List<UploadResult> results = processor.process(user, device, List.of(event, event, event));
        assertEquals(List.of(UploadStatus.APPLIED, UploadStatus.DUPLICATE, UploadStatus.DUPLICATE),
                results.stream().map(UploadResult::status).toList());
        assertEquals(1, stores.events.size());
        assertTrue(stores.errors.isEmpty(), "Doppelte Ereignisse sind kein Fehler");
    }

    @Test
    void zaehltDieselbeQuestVonZweiGeraetenEinmal() {
        UUID quest = uuidV7();
        UploadResult phone = one(put("events", uuidV7(), completion(quest, "2026-12-08")));
        UploadResult laptop = one(put("events", uuidV7(), completion(quest, "2026-12-08")));
        assertEquals(UploadStatus.APPLIED, phone.status());
        assertEquals(UploadStatus.DUPLICATE, laptop.status());
        assertEquals(1, stores.events.size());
    }

    @Test
    void zaehltDieselbeQuestAnZweiTerminenZweimal() {
        UUID quest = uuidV7();
        one(put("events", uuidV7(), completion(quest, "2026-12-07")));
        one(put("events", uuidV7(), completion(quest, "2026-12-08")));
        assertEquals(2, stores.events.size());
    }

    @Test
    void lehntEinenFalschenFachlichenSchluesselAb() {
        Map<String, Object> data = completion(uuidV7(), "once");
        data.put("dedup_key", "selbst-erfunden");
        UploadResult result = one(put("events", uuidV7(), data));
        assertEquals(UploadStatus.REJECTED, result.status());
        assertEquals(0, stores.events.size());
    }

    @Test
    void laesstJedeKartenbewertungEinzelnZaehlen() {
        Map<String, Object> data = new HashMap<>();
        data.put("type", "language.card_reviewed");
        data.put("dedup_key", null);
        data.put("payload", Map.of("v", 1, "cardId", uuidV7().toString(), "rating", 3, "method", "typing"));
        one(put("events", uuidV7(), data));
        one(put("events", uuidV7(), data));
        assertEquals(2, stores.events.size());
    }

    @Test
    void verbietetEreignisseZuAendernOderZuLoeschen() {
        UUID id = uuidV7();
        one(put("events", id, completion(uuidV7(), "once")));
        UploadResult patch = one(new UploadOperation(OpType.PATCH, "events", id, Map.of("local_day", "2026-12-09")));
        UploadResult delete = one(new UploadOperation(OpType.DELETE, "events", id, Map.of()));
        assertEquals(UploadStatus.REJECTED, patch.status());
        assertEquals(UploadStatus.REJECTED, delete.status());
        assertEquals(1, stores.events.size());
    }

    @Test
    void laesstDieLoeschungGegenEineSpaetereFeldaenderungGewinnen() {
        UUID quest = uuidV7();
        one(put("quests", quest, fitnessQuest()));
        one(new UploadOperation(OpType.DELETE, "quests", quest, Map.of()));
        UploadResult patch = one(patch("quests", quest, Map.of("title", "Pull Day")));
        assertEquals(UploadStatus.IGNORED_DELETED, patch.status());
        assertTrue(stores.rows.get("quests").isEmpty());
    }

    @Test
    void lehntFremdeNutzerIdsAb() {
        Map<String, Object> data = fitnessQuest();
        data.put("user_id", otherUser.toString());
        assertEquals(UploadStatus.REJECTED, one(put("quests", uuidV7(), data)).status());
    }

    @Test
    void lehntUnbekannteServerUndGeraetetabellenAb() {
        assertEquals(UploadStatus.REJECTED, one(put("secrets", uuidV7(), Map.of())).status());
        assertEquals(UploadStatus.REJECTED, one(put("users", uuidV7(), Map.of())).status());
        assertEquals(UploadStatus.REJECTED, one(put("card_states", uuidV7(), Map.of())).status());
    }

    @Test
    void lehntIdsAbDieKeineUuidV7Sind() {
        UUID v4 = UUID.fromString("3b241101-e2bb-4255-8caf-4136c566a962");
        assertEquals(UploadStatus.REJECTED, one(put("quests", v4, fitnessQuest())).status());
    }

    @Test
    void lehntUngueltigeUndNichtUnterstuetzteNutzlastenAb() {
        Map<String, Object> invalid = fitnessQuest();
        invalid.put("payload", Map.of("v", 1, "invalid", true));
        Map<String, Object> futureVersion = fitnessQuest();
        futureVersion.put("payload", Map.of("v", 2));
        assertEquals(UploadStatus.REJECTED, one(put("quests", uuidV7(), invalid)).status());
        assertEquals(UploadStatus.REJECTED, one(put("quests", uuidV7(), futureVersion)).status());
    }

    @Test
    void verlangtBeiEinerGeaendertenNutzlastDieArt() {
        UUID quest = uuidV7();
        one(put("quests", quest, fitnessQuest()));
        UploadResult patch = one(patch("quests", quest, Map.of("payload", Map.of("v", 1))));
        assertEquals(UploadStatus.REJECTED, patch.status());
    }

    @Test
    void lehntEineNeueQuestOhneNutzlastAb() {
        Map<String, Object> data = fitnessQuest();
        data.remove("payload");
        assertEquals(UploadStatus.REJECTED, one(put("quests", uuidV7(), data)).status());
        assertTrue(stores.rows.getOrDefault("quests", Map.of()).isEmpty());
    }

    @Test
    void wechseltDieLensNurMitPassenderNutzlast() {
        UUID quest = uuidV7();
        one(put("quests", quest, fitnessQuest()));
        UploadResult withoutPayload = one(patch("quests", quest, Map.of("lens", "dev")));
        UploadResult withPayload = one(patch("quests", quest, Map.of("lens", "dev", "payload", Map.of("v", 1))));
        assertEquals(UploadStatus.REJECTED, withoutPayload.status());
        assertEquals(UploadStatus.APPLIED, withPayload.status());
        assertEquals("dev", stores.rows.get("quests").get(quest).data().get("lens"));
    }

    @Test
    void prueftVorlagenUndEintraegeDesSprachmodulsGegenIhreSchemas() {
        UUID language = uuidV7();
        Map<String, Object> entry = new HashMap<>();
        entry.put("language_id", language.toString());
        entry.put("template_id", uuidV7().toString());
        entry.put("payload", Map.of("v", 1, "fields", List.of(Map.of("key", "word", "value", "beber"))));
        UUID stored = uuidV7();
        assertEquals(UploadStatus.APPLIED, one(put("vocab_entries", stored, entry)).status());

        Map<String, Object> invalid = new HashMap<>(entry);
        invalid.put("payload", Map.of("v", 1, "invalid", true));
        assertEquals(UploadStatus.REJECTED, one(put("vocab_entries", uuidV7(), invalid)).status());
        Map<String, Object> futureVersion = new HashMap<>(entry);
        futureVersion.put("payload", Map.of("v", 2));
        assertEquals(UploadStatus.REJECTED, one(put("vocab_templates", uuidV7(), futureVersion)).status());
        Map<String, Object> withoutPayload = new HashMap<>(entry);
        withoutPayload.remove("payload");
        assertEquals(UploadStatus.REJECTED, one(put("vocab_entries", uuidV7(), withoutPayload)).status());

        // Tags ändern sich ohne Nutzlast; eine geänderte Nutzlast wird wieder geprüft.
        assertEquals(UploadStatus.APPLIED, one(patch("vocab_entries", stored, Map.of("tags", List.of("Essen")))).status());
        assertEquals(UploadStatus.REJECTED,
                one(patch("vocab_entries", stored, Map.of("payload", Map.of("v", 1, "invalid", true)))).status());
        assertEquals(UploadStatus.APPLIED, one(put("languages", language, Map.of("name", "Spanisch", "code", "es"))).status());
    }

    @Test
    void haengtBewertungenNurAnUndZaehltJedeNurEinmal() {
        UUID review = uuidV7();
        Map<String, Object> data = Map.of("card_id", uuidV7().toString(), "rating", 3, "method", "flashcard",
                "reviewed_at", "2026-12-21T08:00:00Z", "local_day", "2026-12-21");
        assertEquals(UploadStatus.APPLIED, one(put("review_logs", review, data)).status());
        assertEquals(UploadStatus.DUPLICATE, one(put("review_logs", review, data)).status());
        assertEquals(UploadStatus.REJECTED, one(patch("review_logs", review, Map.of("rating", 4))).status());
    }

    @Test
    void vergleichtNutzerIdsAlsUuid() {
        Map<String, Object> upperCase = fitnessQuest();
        upperCase.put("user_id", user.toString().toUpperCase());
        Map<String, Object> malformed = fitnessQuest();
        malformed.put("user_id", "kein-konto");
        assertEquals(UploadStatus.APPLIED, one(put("quests", uuidV7(), upperCase)).status());
        assertEquals(UploadStatus.REJECTED, one(put("quests", uuidV7(), malformed)).status());
    }

    @Test
    void haeltAbgelehnteOperationenFestOhneDenRestAufzuhalten() {
        List<UploadResult> results = processor.process(user, device, List.of(
                put("secrets", uuidV7(), Map.of()),
                put("quests", uuidV7(), fitnessQuest())));
        assertEquals(List.of(UploadStatus.REJECTED, UploadStatus.APPLIED),
                results.stream().map(UploadResult::status).toList());
        assertEquals(1, stores.errors.size());
    }

    @Test
    void uebersetztAblehnungenDesSpeichersInEinzelneErgebnisse() {
        stores.rejectedTitles.add("Verletzt eine Prüfung");
        Map<String, Object> rejected = fitnessQuest();
        rejected.put("title", "Verletzt eine Prüfung");
        List<UploadResult> results = processor.process(user, device, List.of(
                put("quests", uuidV7(), rejected),
                put("quests", uuidV7(), fitnessQuest())));
        assertEquals(List.of(UploadStatus.REJECTED, UploadStatus.APPLIED),
                results.stream().map(UploadResult::status).toList());
        assertEquals("Prüfung nicht erfüllt: quests_title_check", results.getFirst().reason());
        assertEquals(1, stores.errors.size());
        assertEquals(1, stores.rows.get("quests").size());
    }

    @Test
    void erzeugtGueltigeUuidV7FuerZeilenDesServers() {
        java.util.Random random = new java.util.Random(42);
        UUID first = Ids.newUuidV7(CLOCK.millis(), random);
        UUID second = Ids.newUuidV7(CLOCK.millis() + 1, random);
        assertTrue(Ids.isUuidV7(first) && Ids.isUuidV7(second));
        assertEquals(CLOCK.millis(), first.getMostSignificantBits() >>> 16);
        assertTrue(first.toString().compareTo(second.toString()) < 0, "Spätere IDs sortieren danach");
    }

    @Test
    void sperrtKontenNachDerLoeschanfrage() {
        stores.lockedAccounts.add(user);
        assertThrows(AccountLockedException.class,
                () -> processor.process(user, device, List.of(put("quests", uuidV7(), fitnessQuest()))));
        assertTrue(stores.rows.isEmpty());
    }
}
