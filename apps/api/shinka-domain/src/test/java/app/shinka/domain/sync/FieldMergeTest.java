package app.shinka.domain.sync;

import static app.shinka.domain.sync.QuestUploads.DAY;
import static app.shinka.domain.sync.QuestUploads.HOUR;
import static app.shinka.domain.sync.QuestUploads.LAPTOP;
import static app.shinka.domain.sync.QuestUploads.MINUTE;
import static app.shinka.domain.sync.QuestUploads.NOW;
import static app.shinka.domain.sync.QuestUploads.PHONE;
import static app.shinka.domain.sync.QuestUploads.TABLET;
import static app.shinka.domain.sync.QuestUploads.all;
import static app.shinka.domain.sync.QuestUploads.fields;
import static app.shinka.domain.sync.QuestUploads.newQuest;
import static app.shinka.domain.sync.QuestUploads.patch;
import static app.shinka.domain.sync.QuestUploads.put;
import static app.shinka.domain.sync.QuestUploads.stamp;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Feldweise Konfliktlösung mit Stempeln und Feldgruppen (E9, E12, ADR 0011). */
class FieldMergeTest {

    private final UUID user = UploadProcessorTest.uuidV7();
    private final UUID device = UploadProcessorTest.uuidV7();
    private final UUID quest = UploadProcessorTest.uuidV7();
    private InMemoryStores stores;
    private UploadProcessor processor;

    @BeforeEach
    void setUp() {
        fresh();
    }

    /** Neuer Server mit derselben Quest, angelegt vor 30 Tagen. */
    private void fresh() {
        stores = new InMemoryStores();
        processor = new UploadProcessor(stores.ports(), Clock.fixed(NOW, ZoneOffset.UTC));
        assertEquals(UploadStatus.APPLIED, upload(put(quest, newQuest(user), all(stamp(-30 * DAY, 0, PHONE)))).status());
    }

    private UploadResult upload(UploadOperation operation) {
        return processor.process(user, device, List.of(operation)).getFirst();
    }

    private Map<String, Object> row() {
        return stores.row("quests", quest).data();
    }

    private Map<String, FieldStamp> versions() {
        return stores.row("quests", quest).versions();
    }

    @Test
    void fuehrtAenderungenVerschiedenerFelderZusammen() {
        upload(patch(quest, fields("title", "Pull Day"), Map.of("title", stamp(-20 * MINUTE, 0, PHONE))));
        upload(patch(quest, fields("priority", 2), Map.of("priority", stamp(-25 * MINUTE, 0, LAPTOP))));
        assertEquals("Pull Day", row().get("title"));
        assertEquals(2, row().get("priority"));
    }

    @Test
    void laesstDenNeuerenStempelGewinnenAuchWennErZuerstAnkommt() {
        UploadResult newer = upload(patch(quest, fields("title", "Neu"), Map.of("title", stamp(-10 * MINUTE, 0, LAPTOP))));
        UploadResult older = upload(patch(quest, fields("title", "Alt"), Map.of("title", stamp(-20 * MINUTE, 0, PHONE))));
        assertEquals(UploadStatus.APPLIED, newer.status());
        assertEquals(UploadStatus.IGNORED_STALE, older.status());
        assertEquals("Neu", row().get("title"));
    }

    @Test
    void entscheidetBeiGleicherZeitNachDerGeraeteId() {
        for (boolean phoneFirst : List.of(true, false)) {
            fresh();
            UploadOperation phone = patch(quest, fields("title", "Telefon"), Map.of("title", stamp(-MINUTE, 4, PHONE)));
            UploadOperation laptop = patch(quest, fields("title", "Laptop"), Map.of("title", stamp(-MINUTE, 4, LAPTOP)));
            upload(phoneFirst ? phone : laptop);
            upload(phoneFirst ? laptop : phone);
            assertEquals("Laptop", row().get("title"), "Die größere Geräte-ID gewinnt");
        }
    }

    @Test
    void ergibtInJederReihenfolgeDasselbeErgebnis() {
        List<UploadOperation> operations = List.of(
                patch(quest, fields("title", "A"), Map.of("title", stamp(-30 * MINUTE, 0, PHONE))),
                patch(quest, fields("title", "B", "priority", 2),
                        Map.of("title", stamp(-20 * MINUTE, 0, LAPTOP), "priority", stamp(-20 * MINUTE, 0, LAPTOP))),
                patch(quest, fields("priority", 3), Map.of("priority", stamp(-25 * MINUTE, 0, TABLET))),
                patch(quest, fields("status", "done"), Map.of("status", stamp(-10 * MINUTE, 0, PHONE))),
                patch(quest, fields("title", "E"), Map.of("title", stamp(-20 * MINUTE, 0, TABLET))));
        Map<String, Object> expectedRow = null;
        Map<String, FieldStamp> expectedVersions = null;
        for (List<UploadOperation> order : permutations(operations)) {
            fresh();
            order.forEach(this::upload);
            if (expectedRow == null) {
                expectedRow = new HashMap<>(row());
                expectedVersions = new HashMap<>(versions());
            }
            assertEquals(expectedRow, row());
            assertEquals(expectedVersions, versions());
        }
        assertEquals("E", expectedRow.get("title"), "Gleiche Zeit wie B, größere Geräte-ID");
        assertEquals(2, expectedRow.get("priority"));
        assertEquals("done", expectedRow.get("status"));
    }

    @Test
    void nimmtNachLangerOfflineZeitNurWasNeuerIst() {
        UploadOperation online = patch(quest, fields("title", "Online"), Map.of("title", stamp(-5 * DAY, 0, LAPTOP)));
        UploadOperation offline = patch(quest, fields("title", "Offline", "priority", 3),
                Map.of("title", stamp(-13 * DAY, 0, PHONE), "priority", stamp(-12 * DAY, 0, PHONE)));
        upload(online);
        UploadResult late = upload(offline);
        assertEquals(UploadStatus.APPLIED, late.status());
        assertTrue(late.reason().contains("title"), late.reason());
        Map<String, Object> afterwards = new HashMap<>(row());

        fresh();
        upload(offline);
        upload(online);
        assertEquals(afterwards, row());
        assertEquals("Online", row().get("title"));
        assertEquals(3, row().get("priority"));
    }

    @Test
    void ignoriertEinenWiederholtenUploadOhneAenderung() {
        UploadOperation change = patch(quest, fields("title", "Pull Day"), Map.of("title", stamp(-MINUTE, 0, PHONE)));
        assertEquals(UploadStatus.APPLIED, upload(change).status());
        Map<String, Object> before = new HashMap<>(row());
        assertEquals(UploadStatus.IGNORED_STALE, upload(change).status());
        assertEquals(before, row());
    }

    @Test
    void verlangtFuerJedeFeldaenderungEinenGueltigenStempel() {
        List<Map<String, Object>> invalid = new ArrayList<>();
        invalid.add(fields("title", "Ohne Stempel"));
        invalid.add(fields("title", "Kein Stempel", "field_versions", Map.of("title", "gestern")));
        invalid.add(fields("title", "Anderes Feld", "field_versions", Map.of("priority", stamp(0, 0, PHONE))));
        invalid.add(fields("title", "Großbuchstaben", "field_versions", Map.of("title", stamp(0, 0, PHONE).toUpperCase())));
        for (Map<String, Object> data : invalid) {
            UploadResult result = upload(new UploadOperation(OpType.PATCH, "quests", quest, data));
            assertEquals(UploadStatus.REJECTED, result.status(), String.valueOf(data.get("title")));
        }
        assertEquals("Push Day", row().get("title"));
    }

    @Test
    void nutztDenZeilenstempelFuerJedesGeschriebeneFeld() {
        assertEquals(Set.of("title", "status", "priority", "payload"), versions().keySet());
        assertEquals(1, Set.copyOf(versions().values()).size());
    }

    @Test
    void aendertFeldgruppenNurVollstaendig() {
        UploadResult partial = upload(patch(quest, fields("due_on", "2026-12-10"), Map.of("due", stamp(-MINUTE, 0, PHONE))));
        UploadResult complete = upload(patch(quest, fields("due_on", "2026-12-10", "due_at", null, "due_tz", null),
                Map.of("due", stamp(-MINUTE, 1, PHONE))));
        assertEquals(UploadStatus.REJECTED, partial.status());
        assertTrue(partial.reason().contains("due_on, due_at, due_tz"), partial.reason());
        assertEquals(UploadStatus.APPLIED, complete.status());
        assertEquals("2026-12-10", row().get("due_on"));
    }

    @Test
    void mischtKeineTermineZweierGeraete() {
        UploadOperation appointment = patch(quest,
                fields("due_on", "2026-12-09", "due_at", "2026-12-09T17:00:00Z", "due_tz", "Europe/Berlin"),
                Map.of("due", stamp(-30 * MINUTE, 0, PHONE)));
        UploadOperation allDay = patch(quest, fields("due_on", "2026-12-10", "due_at", null, "due_tz", null),
                Map.of("due", stamp(-20 * MINUTE, 0, LAPTOP)));
        for (boolean appointmentFirst : List.of(true, false)) {
            fresh();
            upload(appointmentFirst ? appointment : allDay);
            upload(appointmentFirst ? allDay : appointment);
            assertEquals("2026-12-10", row().get("due_on"));
            assertNull(row().get("due_at"));
            assertNull(row().get("due_tz"));
        }
    }

    @Test
    void setztBeiPutFehlendeGruppenfelderAufNull() {
        UUID allDay = UploadProcessorTest.uuidV7();
        Map<String, Object> data = newQuest(user);
        data.put("due_on", "2026-12-24");
        upload(put(allDay, data, all(stamp(-MINUTE, 0, PHONE))));
        Map<String, Object> stored = stores.row("quests", allDay).data();
        assertTrue(stored.containsKey("due_at") && stored.get("due_at") == null);
        assertTrue(stored.containsKey("due_tz") && stored.get("due_tz") == null);
        assertTrue(stores.row("quests", allDay).versions().containsKey("due"));
    }

    @Test
    void begrenztStempelAusDerZukunftAufDieServerzeit() {
        upload(patch(quest, fields("title", "Uhr geht vor"), Map.of("title", stamp(DAY, 0, PHONE))));
        assertEquals(NOW.toEpochMilli(), versions().get("title").wallMs());
        UploadResult later = upload(patch(quest, fields("title", "Richtige Uhr"), Map.of("title", stamp(MINUTE, 0, LAPTOP))));
        assertEquals(UploadStatus.APPLIED, later.status());
        assertEquals("Richtige Uhr", row().get("title"), "Ohne Begrenzung hätte die vorgehende Uhr einen Tag lang gewonnen");
    }

    @Test
    void laesstStempelInnerhalbDerErlaubtenAbweichungUnveraendert() {
        String slightlyAhead = stamp(4 * MINUTE, 0, PHONE);
        upload(patch(quest, fields("title", "Vier Minuten vor"), Map.of("title", slightlyAhead)));
        assertEquals(slightlyAhead, versions().get("title").text());
    }

    @Test
    void behaeltDieReihenfolgeBegrenzterStempelEinesGeraets() {
        List<UploadResult> results = processor.process(user, device, List.of(
                patch(quest, fields("title", "Erst"), Map.of("title", stamp(DAY, 0, PHONE))),
                patch(quest, fields("title", "Dann"), Map.of("title", stamp(DAY + 1, 0, PHONE)))));
        assertEquals(List.of(UploadStatus.APPLIED, UploadStatus.APPLIED), results.stream().map(UploadResult::status).toList());
        assertEquals("Dann", row().get("title"));
    }

    @Test
    void schreibtKeineSpaltenDieDerServerPflegt() {
        UploadResult result = upload(patch(quest, fields("updated_at", "2030-01-01T00:00:00Z", "payload_version", 9),
                Map.of(FieldGroups.ROW_KEY, stamp(0, 0, PHONE))));
        assertEquals(UploadStatus.IGNORED_STALE, result.status());
        assertFalse(row().containsKey("updated_at"));
        assertFalse(row().containsKey("payload_version"));
    }

    @Test
    void ergibtBeiWiederholtemUploadMitVorgehenderUhrDenselbenStand() {
        UploadOperation ahead = patch(quest, fields("title", "Uhr geht vor"), Map.of("title", stamp(DAY, 0, PHONE)));
        upload(ahead);
        upload(patch(quest, fields("title", "Später korrekt"), Map.of("title", stamp(2 * MINUTE, 0, LAPTOP))));
        processor = new UploadProcessor(stores.ports(), Clock.fixed(NOW.plusSeconds(3_600), ZoneOffset.UTC));
        UploadResult retry = upload(ahead);
        assertEquals(UploadStatus.IGNORED_STALE, retry.status());
        assertEquals("Später korrekt", row().get("title"), "Die Wiederholung überschreibt die spätere Änderung nicht");
    }

    @Test
    void haeltJedeKorrekturFestUndAendertNurDenStempel() {
        UploadResult result = upload(patch(quest, fields("title", "Inhalt bleibt"), Map.of("title", stamp(DAY, 0, PHONE))));
        assertTrue(result.reason().contains("Zeitstempel korrigiert"), result.reason());
        assertEquals("Inhalt bleibt", row().get("title"));
        assertEquals(1, stores.corrections.size());
        StampCorrections.Correction correction = stores.corrections.getFirst();
        assertEquals(stamp(DAY, 0, PHONE), correction.original().text());
        assertEquals(versions().get("title"), correction.corrected());
        assertEquals(quest, correction.rowId());
    }

    @Test
    void laesstEineNachgehendeUhrGewinnenSobaldSieDenNeuerenStempelGesehenHat() {
        FieldStamp laptop = FieldStamp.parse(stamp(-HOUR, 0, LAPTOP)).orElseThrow();
        upload(patch(quest, fields("title", "Vom Laptop"), Map.of("title", laptop.text())));
        FieldStamp phoneAfterSync = new FieldStamp(laptop.wallMs(), laptop.counter() + 1, PHONE);
        upload(patch(quest, fields("title", "Vom Telefon danach"), Map.of("title", phoneAfterSync.text())));
        assertEquals("Vom Telefon danach", row().get("title"),
                "Die hybride Uhr zieht am gesehenen Stempel nach, auch wenn die Geräteuhr Tage nachgeht");
    }

    private static <T> List<List<T>> permutations(List<T> items) {
        if (items.isEmpty()) {
            return List.of(List.of());
        }
        List<List<T>> result = new ArrayList<>();
        for (int index = 0; index < items.size(); index++) {
            List<T> rest = new ArrayList<>(items);
            T first = rest.remove(index);
            for (List<T> tail : permutations(rest)) {
                List<T> order = new ArrayList<>();
                order.add(first);
                order.addAll(tail);
                result.add(order);
            }
        }
        return result;
    }
}
