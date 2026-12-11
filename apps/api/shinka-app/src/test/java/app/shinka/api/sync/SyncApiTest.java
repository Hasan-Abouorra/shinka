package app.shinka.api.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.shinka.api.ApiTestSupport;
import app.shinka.api.ContractCheck;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Upload, Wiederherstellen und Sync-Tokens über HTTP gegen PostgreSQL (ADR 0002, ADR 0011, ADR 0015). */
class SyncApiTest extends ApiTestSupport {

    @Test
    void stelltSyncTokensAusDiePowerSyncPruefenKann() throws Exception {
        String login = token(newSubject());
        UUID userId = signIn(login);
        Map<String, Object> issued = syncToken(login, UUID.randomUUID(), 0).expect(200).json();
        ContractCheck.assertConforms(issued, "SyncToken");

        SignedJWT token = SignedJWT.parse((String) issued.get("token"));
        JWKSet published = JWKSet.parse(get("/.well-known/jwks.json", null).expect(200).body());
        ECKey key = (ECKey) published.getKeyByKeyId(token.getHeader().getKeyID());
        assertTrue(token.verify(new ECDSAVerifier(key)), "Signatur passt zum veröffentlichten Schlüssel");
        JWTClaimsSet claims = token.getJWTClaimsSet();
        assertEquals(userId.toString(), claims.getSubject(), "sub ist die eigene Nutzer-ID");
        assertEquals(List.of(SYNC_AUDIENCE), claims.getAudience());
        assertEquals(SYNC_ISSUER, claims.getIssuer());
        Duration lifetime = Duration.between(claims.getIssueTime().toInstant(), claims.getExpirationTime().toInstant());
        assertTrue(!lifetime.isNegative() && lifetime.compareTo(Duration.ofMinutes(60)) <= 0, "Höchstens 60 Minuten");
        Instant serverTime = Instant.parse((String) issued.get("serverTime"));
        assertTrue(Duration.between(serverTime, Instant.now()).abs().compareTo(Duration.ofMinutes(1)) < 0);
    }

    @Test
    void ergibtBeiWiederholtenUploadsDenselbenStand() {
        String login = token(newSubject());
        signIn(login);
        UUID device = UUID.randomUUID();
        UUID quest = newUuidV7();
        List<Map<String, Object>> operations = List.of(putQuest(quest, "Lesen", device));
        assertEquals(List.of("APPLIED"), statuses(upload("/v1/sync/upload", login, device, operations).expect(200)));
        List<String> retry = statuses(upload("/v1/sync/upload", login, device, operations).expect(200));
        assertEquals(retry, statuses(upload("/v1/sync/upload", login, device, operations).expect(200)),
                "Jede Wiederholung liefert dasselbe Ergebnis");
        assertEquals(1, count("SELECT count(*) FROM quests WHERE id = ?", quest));
        assertEquals("Lesen", text("SELECT title FROM quests WHERE id = ?", quest));
    }

    @Test
    void lehntUngueltigeNutzlastenUndFremdeZeilenEinzelnAb() {
        String mine = token(newSubject());
        String theirs = token(newSubject());
        signIn(mine);
        signIn(theirs);
        UUID myDevice = UUID.randomUUID();
        UUID theirDevice = UUID.randomUUID();
        UUID theirQuest = newUuidV7();
        upload("/v1/sync/upload", theirs, theirDevice, List.of(putQuest(theirQuest, "Fremd", theirDevice))).expect(200);

        UUID valid = newUuidV7();
        List<String> results = statuses(upload("/v1/sync/upload", mine, myDevice, List.of(
                putQuest(newUuidV7(), "Ohne Version", Map.of(), myDevice),
                putQuest(theirQuest, "Übernommen", myDevice),
                deleteQuest(theirQuest),
                putQuest(valid, "Gültig", myDevice))).expect(200));
        assertEquals(List.of("REJECTED", "REJECTED", "REJECTED", "APPLIED"), results,
                "Abgelehnte Operationen halten die übrigen nicht auf");
        assertEquals("Fremd", text("SELECT title FROM quests WHERE id = ?", theirQuest), "Fremde Zeile unverändert");
        assertEquals(1, count("SELECT count(*) FROM quests WHERE id = ?", valid));
    }

    @Test
    void weistVerstoesseGegenDenVertragMit400Ab() {
        String login = token(newSubject());
        signIn(login);
        UUID device = UUID.randomUUID();
        List<Map<String, Object>> tooMany = new ArrayList<>();
        for (int index = 0; index <= SyncController.MAX_OPERATIONS; index++) {
            tooMany.add(putQuest(newUuidV7(), "Viele", device));
        }
        List<Response> invalid = List.of(
                post("/v1/sync/upload", login, json(Map.of("operations", List.of(putQuest(newUuidV7(), "x", device))))),
                upload("/v1/sync/upload", login, device, List.of()),
                upload("/v1/sync/upload", login, device, tooMany),
                upload("/v1/sync/upload", login, device, List.of(Map.of("op", "MERGE", "table", "quests",
                        "id", newUuidV7().toString()))),
                post("/v1/sync/token", login, json(Map.of("deviceId", device.toString(), "pendingUploads", -1))),
                post("/v1/sync/token", login, "kein json"));
        for (Response response : invalid) {
            response.expect(400);
        }
        assertEquals(0, count("SELECT count(*) FROM quests WHERE title = 'Viele'"), "Nichts davon wurde übernommen");
    }

    @Test
    void weistAbgemeldeteUndAbgelaufeneGeraeteMit409Ab() {
        String login = token(newSubject());
        signIn(login);
        UUID signedOut = UUID.randomUUID();
        UUID idle = UUID.randomUUID();
        syncToken(login, signedOut, 0).expect(200);
        syncToken(login, idle, 0).expect(200);
        post("/v1/devices/" + signedOut + "/sign-out", login, "").expect(204);
        execute("UPDATE device_sync_states SET last_seen_at = now() - interval '181 days' WHERE device_id = ?", idle);

        for (UUID device : List.of(signedOut, idle)) {
            Response upload = upload("/v1/sync/upload", login, device, List.of(putQuest(newUuidV7(), "Alt", device)));
            upload.expect(409);
            assertEquals("/probleme/geraet-abgemeldet", upload.json().get("type"));
            syncToken(login, device, 0).expect(409);
        }
        assertEquals("inactive", text("SELECT revoke_reason FROM device_sync_states WHERE device_id = ?", idle),
                "Abgelaufen ohne Lauf der Wartungsaufgabe");
        assertEquals(0, count("SELECT count(*) FROM quests WHERE title = 'Alt'"));
    }

    @Test
    void stelltGeloeschteZeilenNurAusdruecklichWiederHer() {
        String login = token(newSubject());
        signIn(login);
        UUID device = UUID.randomUUID();
        UUID quest = newUuidV7();
        upload("/v1/sync/upload", login, device, List.of(putQuest(quest, "Einmal", device))).expect(200);
        assertEquals(List.of("APPLIED"), statuses(upload("/v1/sync/upload", login, device, List.of(deleteQuest(quest)))
                .expect(200)));
        assertEquals(List.of("IGNORED_DELETED"), statuses(upload("/v1/sync/upload", login, device,
                List.of(putQuest(quest, "Zurück?", device))).expect(200)));
        assertEquals(0, count("SELECT count(*) FROM quests WHERE id = ?", quest));

        assertEquals(List.of("APPLIED"), statuses(upload("/v1/sync/restore", login, device,
                List.of(putQuest(quest, "Wiederhergestellt", device))).expect(200)));
        assertEquals("Wiederhergestellt", text("SELECT title FROM quests WHERE id = ?", quest));
    }
}
