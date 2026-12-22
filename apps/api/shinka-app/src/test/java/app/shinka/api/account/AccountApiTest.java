package app.shinka.api.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.ApiTestSupport;
import app.shinka.api.ContractCheck;
import app.shinka.api.maintenance.MaintenanceJobs;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Konten, Export und Kontolöschung über HTTP gegen PostgreSQL (E7, ADR 0017). */
class AccountApiTest extends ApiTestSupport {

    @Autowired
    private MaintenanceJobs maintenance;

    @Test
    void legtBeiWiederholterAnmeldungKeinZweitesKontoAn() {
        String subject = newSubject();
        UUID first = signIn(token(subject));
        assertEquals(first, signIn(token(subject)), "Auch mit einem neuen Token dasselbe Konto");
        assertEquals(1, count("SELECT count(*) FROM identities WHERE subject = ?", subject));
    }

    @Test
    void legtBeiGleichzeitigenErstenAnmeldungenNurEinKontoAn() throws Exception {
        String subject = newSubject();
        String login = token(subject);
        ExecutorService pool = Executors.newFixedThreadPool(8);
        Set<UUID> accounts = new HashSet<>();
        try {
            List<Future<UUID>> attempts = new ArrayList<>();
            for (int attempt = 0; attempt < 8; attempt++) {
                attempts.add(pool.submit(() -> signIn(login)));
            }
            for (Future<UUID> attempt : attempts) {
                accounts.add(attempt.get(60, TimeUnit.SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }
        assertEquals(1, accounts.size(), "Alle Anfragen ergeben dasselbe Konto");
        assertEquals(1, count("SELECT count(*) FROM identities WHERE subject = ?", subject));
        assertEquals(0, count("SELECT count(*) FROM users u WHERE NOT EXISTS "
                + "(SELECT 1 FROM identities i WHERE i.user_id = u.id)"), "Kein verwaistes Konto bleibt zurück");
    }

    @Test
    void loeschtSofortUndEinAltesTokenBringtNichtsZurueck() {
        String subject = newSubject();
        String login = token(subject);
        UUID userId = signIn(login);
        UUID phone = UUID.randomUUID();
        syncToken(login, phone, 0).expect(200);
        upload("/v1/sync/upload", login, phone, List.of(putQuest(newUuidV7(), "Laufen", phone))).expect(200);

        Map<String, Object> deletion = delete("/v1/account", login).expect(202).json();
        ContractCheck.assertConforms(deletion, "AccountDeletion");
        assertEquals("deleted", deletion.get("status"), "Ohne Frist in derselben Anfrage gelöscht");
        assertTrue(PROVIDER.wasDeleted(subject), "Auch beim Anmeldedienst, samt seinen Sitzungen");
        assertAllDataGone(userId);

        for (Response stale : List.of(post("/v1/account", login, ""), syncToken(login, phone, 0),
                get("/v1/devices", login), get("/v1/account/export", login))) {
            stale.expect(401);
            assertEquals("/probleme/anmeldung-unbekannt", stale.json().get("type"));
        }
        assertEquals(0, count("SELECT count(*) FROM identities WHERE subject = ?", subject),
                "Ein Token aus der Zeit vor der Löschung bringt kein Konto zurück");
        delete("/v1/account", login).expect(404);
    }

    @Test
    void sperrtBeiAusfallDesAnmeldedienstesUndWiederholtDieLoeschung() {
        String subject = newSubject();
        String login = token(subject);
        UUID userId = signIn(login);
        UUID phone = UUID.randomUUID();
        syncToken(login, phone, 0).expect(200);
        upload("/v1/sync/upload", login, phone, List.of(putQuest(newUuidV7(), "Lesen", phone))).expect(200);

        Map<String, Object> deletion;
        PROVIDER.unavailable(true);
        try {
            deletion = delete("/v1/account", login).expect(202).json();
            ContractCheck.assertConforms(deletion, "AccountDeletion");
            assertEquals("deletion_requested", deletion.get("status"));
            assertEquals(deletion, delete("/v1/account", login).expect(202).json(), "Eine Wiederholung ändert nichts");
            assertEquals(2, count("SELECT purge_attempts FROM users WHERE id = ?", userId), "Jeder Versuch ist vermerkt");
            assertEquals("account_deleted", text("SELECT revoke_reason FROM device_sync_states WHERE device_id = ?", phone));
            for (Response locked : List.of(syncToken(login, phone, 0), syncToken(login, UUID.randomUUID(), 0),
                    upload("/v1/sync/upload", login, phone, List.of(putQuest(newUuidV7(), "Neu", phone))),
                    get("/v1/account/export", login), get("/v1/devices", login))) {
                locked.expect(403);
                assertEquals("/probleme/konto-gesperrt", locked.json().get("type"));
            }
            assertEquals("deletion_requested", post("/v1/account", login, "").expect(200).json().get("status"));
        } finally {
            PROVIDER.unavailable(false);
        }

        MaintenanceJobs.Report report = maintenance.runAll();
        assertTrue(report.accounts().purged() >= 1, "Die Wartungsaufgabe wiederholt die Löschung");
        assertTrue(PROVIDER.wasDeleted(subject));
        assertAllDataGone(userId);
        post("/v1/account", login, "").expect(401);
    }

    @Test
    void brichtDieErsteAnmeldungOhneAnmeldedienstVerstaendlichAbUndLegtNichtsAn() {
        String subject = newSubject();
        PROVIDER.unavailable(true);
        try {
            Response refused = post("/v1/account", token(subject), "").expect(503);
            assertEquals("/probleme/dienst-nicht-erreichbar", refused.json().get("type"));
            assertEquals("30", refused.header("Retry-After"), "Die App weiß, wann sie es erneut versucht");
            assertEquals(0, count("SELECT count(*) FROM identities WHERE subject = ?", subject), "Kein halbes Konto");
        } finally {
            PROVIDER.unavailable(false);
        }
        signIn(token(subject));
        assertEquals(1, count("SELECT count(*) FROM identities WHERE subject = ?", subject), "Der neue Versuch klappt");
    }

    @Test
    void exportiertNurEigeneDatenAlsDateiUndWiederholbar() {
        String mine = token(newSubject());
        String theirs = token(newSubject());
        UUID me = signIn(mine);
        UUID other = signIn(theirs);
        UUID myDevice = UUID.randomUUID();
        UUID theirDevice = UUID.randomUUID();
        UUID myQuest = newUuidV7();
        UUID theirQuest = newUuidV7();
        upload("/v1/sync/upload", mine, myDevice, List.of(putQuest(myQuest, "Meine", myDevice))).expect(200);
        upload("/v1/sync/upload", theirs, theirDevice, List.of(putQuest(theirQuest, "Fremde", theirDevice))).expect(200);

        Response export = get("/v1/account/export", mine).expect(200);
        assertTrue(export.header("Content-Disposition").startsWith("attachment"));
        assertTrue(export.header("Content-Disposition").contains("shinka-export-"));
        Map<String, Object> document = export.json();
        ContractCheck.assertConforms(document, "AccountExport");
        assertEquals(me.toString(), document.get("userId"));
        assertTrue(export.body().contains(myQuest.toString()));
        assertFalse(export.body().contains(theirQuest.toString()), "Keine fremden Zeilen");
        assertFalse(export.body().contains(other.toString()), "Kein Bezug auf das andere Konto");
        assertEquals(document.get("tables"), get("/v1/account/export", mine).expect(200).json().get("tables"),
                "Wiederholte Exporte liefern dieselben Daten");
    }

    @Test
    void nimmtEineSpracheGegenDieSchemasAnUndExportiertIhreVokabelnAlsCsv() {
        String mine = token(newSubject());
        String theirs = token(newSubject());
        signIn(mine);
        signIn(theirs);
        UUID phone = UUID.randomUUID();
        UUID quest = newUuidV7();
        UUID language = newUuidV7();
        UUID template = newUuidV7();
        UUID entry = newUuidV7();
        Map<String, Object> templatePayload = Map.of("v", 1,
                "fields", List.of(
                        Map.of("key", "word", "label", "Wort", "required", true, "script", "target"),
                        Map.of("key", "meaning", "label", "Bedeutung", "required", true, "script", "base"),
                        Map.of("key", "example", "label", "Beispielsatz", "required", false, "script", "target")),
                "forward", Map.of("front", List.of("word"), "back", List.of("meaning", "example")),
                "reverse", Map.of("front", List.of("meaning"), "back", List.of("word", "example")),
                "answers", List.of("word"));
        List<Map<String, Object>> operations = List.of(
                put("quests", quest, Map.of("title", "Spanisch", "lens", "language",
                        "payload", Map.of("v", 1, "languageId", language.toString()), "recurrence_rule", "FREQ=DAILY",
                        "due_on", "2026-12-21"), phone),
                put("languages", language, Map.of("name", "Spanisch", "code", "es", "daily_quest_id", quest.toString()), phone),
                put("vocab_templates", template, Map.of("language_id", language.toString(), "payload", templatePayload), phone),
                put("vocab_entries", entry, Map.of("language_id", language.toString(), "template_id", template.toString(),
                        "payload", Map.of("v", 1, "fields", List.of(Map.of("key", "word", "value", "beber"),
                                Map.of("key", "meaning", "value", "trinken, \"saufen\""),
                                Map.of("key", "example", "value", "Bebo agua.\nIch trinke Wasser."))),
                        "tags", List.of("Essen", "Verben")), phone),
                put("cards", newUuidV7(), Map.of("entry_id", entry.toString(), "direction", "forward"), phone),
                put("vocab_entries", newUuidV7(), Map.of("language_id", language.toString(), "template_id", template.toString(),
                        "payload", Map.of("v", 1, "fields", List.of(Map.of("key", "word", "value", "")))), phone),
                Map.of("op", "PUT", "table", "review_logs", "id", newUuidV7().toString(), "data", Map.of(
                        "card_id", newUuidV7().toString(), "rating", 3, "method", "typing",
                        "reviewed_at", "2026-12-21T08:00:00Z", "local_day", "2026-12-21")));
        assertEquals(List.of("APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "REJECTED", "APPLIED"),
                statuses(upload("/v1/sync/upload", mine, phone, operations).expect(200)),
                "Ein leeres Feld lehnt das Schema ab; alles andere kommt an");

        Response csv = get("/v1/account/export/vocabulary", mine).expect(200);
        assertTrue(csv.header("Content-Type").startsWith("text/csv"));
        assertTrue(csv.header("Content-Disposition").contains("shinka-vokabeln-"));
        assertEquals("\uFEFFlanguage,code,word,meaning,example,tags\r\n"
                + "Spanisch,es,beber,\"trinken, \"\"saufen\"\"\",\"Bebo agua.\nIch trinke Wasser.\",Essen;Verben\r\n",
                csv.body());
        assertEquals("\uFEFFlanguage,code,tags\r\n", get("/v1/account/export/vocabulary", theirs).expect(200).body(),
                "Ein anderes Konto sieht nur die Kopfzeile");
        get("/v1/account/export/vocabulary", null).expect(401);
    }

    /** PUT mit einem Stempel des Geräts für alle Felder. */
    private static Map<String, Object> put(String table, UUID id, Map<String, Object> data, UUID deviceId) {
        Map<String, Object> stamped = new java.util.HashMap<>(data);
        stamped.put("field_versions", Map.of("*", stamp(java.time.Instant.now(), deviceId)));
        return Map.of("op", "PUT", "table", table, "id", id.toString(), "data", stamped);
    }
}
