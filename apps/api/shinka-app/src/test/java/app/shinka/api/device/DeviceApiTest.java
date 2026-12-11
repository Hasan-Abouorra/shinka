package app.shinka.api.device;

import static org.junit.jupiter.api.Assertions.assertEquals;

import app.shinka.api.ApiTestSupport;
import app.shinka.api.ContractCheck;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Geräteverwaltung über HTTP: nur eigene Geräte, Abmelden wirkt sofort (E13, ADR 0017). */
class DeviceApiTest extends ApiTestSupport {

    @Test
    void zeigtNurEigeneGeraeteMitAblaufdatum() {
        String mine = token(newSubject());
        String theirs = token(newSubject());
        signIn(mine);
        signIn(theirs);
        UUID phone = UUID.randomUUID();
        UUID laptop = UUID.randomUUID();
        syncToken(mine, phone, 0).expect(200);
        syncToken(mine, laptop, 2).expect(200);
        syncToken(theirs, UUID.randomUUID(), 0).expect(200);

        List<Object> devices = get("/v1/devices", mine).expect(200).jsonList();
        ContractCheck.assertConformsToArrayOf(devices, "Device");
        assertEquals(2, devices.size(), "Nur die eigenen Geräte");
        for (Object device : devices) {
            assertEquals("ACTIVE", ((Map<?, ?>) device).get("state"));
        }
    }

    @Test
    void entferntKeineFremdenGeraete() {
        String mine = token(newSubject());
        String theirs = token(newSubject());
        signIn(mine);
        signIn(theirs);
        UUID theirPhone = UUID.randomUUID();
        syncToken(theirs, theirPhone, 0).expect(200);

        assertEquals("/probleme/geraet-unbekannt", delete("/v1/devices/" + theirPhone, mine).expect(404).json().get("type"));
        post("/v1/devices/" + theirPhone + "/sign-out", mine, "").expect(404);
        syncToken(theirs, theirPhone, 0).expect(200);
    }

    @Test
    void meldetGeraeteAbUndBleibtBeiWiederholungenGleich() {
        String login = token(newSubject());
        signIn(login);
        UUID lost = UUID.randomUUID();
        UUID current = UUID.randomUUID();
        syncToken(login, lost, 0).expect(200);
        syncToken(login, current, 0).expect(200);

        delete("/v1/devices/" + lost, login).expect(204);
        delete("/v1/devices/" + lost, login).expect(204);
        post("/v1/devices/" + current + "/sign-out", login, "").expect(204);
        syncToken(login, lost, 0).expect(409);
        syncToken(login, current, 0).expect(409);

        List<Object> devices = get("/v1/devices", login).expect(200).jsonList();
        ContractCheck.assertConformsToArrayOf(devices, "Device");
        Map<String, String> reasons = new java.util.HashMap<>();
        for (Object device : devices) {
            Map<?, ?> entry = (Map<?, ?>) device;
            assertEquals("REVOKED", entry.get("state"));
            reasons.put((String) entry.get("deviceId"), (String) entry.get("revokeReason"));
        }
        assertEquals(Map.of(lost.toString(), "REMOVED", current.toString(), "SIGNED_OUT"), reasons);

        UUID fresh = UUID.randomUUID();
        syncToken(login, fresh, 0).expect(200);
    }
}
