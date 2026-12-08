package app.shinka.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import app.shinka.domain.sync.StoreRejection;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class JsonTest {

    @Test
    void schreibtVerschachtelteWerte() {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("v", 1);
        payload.put("exercise", "Bankdrücken");
        payload.put("weightKg", 82.5);
        payload.put("rpe", null);
        payload.put("tags", List.of("push", true, new BigDecimal("1E+3")));
        assertEquals("{\"v\":1,\"exercise\":\"Bankdrücken\",\"weightKg\":82.5,\"rpe\":null,\"tags\":[\"push\",true,1E+3]}",
                Json.write(payload));
    }

    @Test
    void maskiertSteuerzeichenUndAnfuehrungszeichen() {
        assertEquals("\"Zeile 1\\nZeile 2 \\\"zitiert\\\" \\\\ \\t \\u0001 🌱\"",
                Json.write("Zeile 1\nZeile 2 \"zitiert\" \\ \t \u0001 🌱"));
    }

    @Test
    void lehntWerteOhneJsonFormAb() {
        assertThrows(StoreRejection.class, () -> Json.write(Double.NaN));
        assertThrows(StoreRejection.class, () -> Json.write(Map.of(1, "Schlüssel als Zahl")));
        assertThrows(StoreRejection.class, () -> Json.write(new Object()));
        assertEquals("[1,2]", Json.write(Arrays.asList(1, 2)));
    }
}
