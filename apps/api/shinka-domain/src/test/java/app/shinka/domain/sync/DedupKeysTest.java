package app.shinka.domain.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class DedupKeysTest {

    @Test
    void bildetDenSchluesselAusQuestUndTermin() {
        Optional<String> key = DedupKeys.compute("quest.completed",
                Map.of("questId", "0193a5b0-7c00-7000-8000-000000000001", "occurrence", "2026-12-08"));
        assertEquals(Optional.of("quest.completed:0193a5b0-7c00-7000-8000-000000000001:2026-12-08"), key);
    }

    @Test
    void gibtKartenbewertungenKeinenSchluessel() {
        assertTrue(DedupKeys.compute("language.card_reviewed", Map.of("cardId", "x")).isEmpty());
    }

    @Test
    void zaehltEineWiedererkannteKarteJeTagEinmal() {
        // ADR 0026: Multiple Choice und Zuordnen am selben Tag ergeben denselben Schlüssel.
        Map<String, Object> choice = Map.of("cardId", "0193a5b0-7c00-7000-8000-000000000001", "day", "2026-12-23",
                "method", "multiple_choice");
        Map<String, Object> matching = Map.of("cardId", "0193a5b0-7c00-7000-8000-000000000001", "day", "2026-12-23",
                "method", "matching");
        assertEquals(Optional.of("language.card_recognized:0193a5b0-7c00-7000-8000-000000000001:2026-12-23"),
                DedupKeys.compute("language.card_recognized", choice));
        assertEquals(DedupKeys.compute("language.card_recognized", choice),
                DedupKeys.compute("language.card_recognized", matching));
    }

    @Test
    void gibtRasttagenKeinenSchluessel() {
        // ADR 0027: Eintragen und Zurücknehmen wechseln sich ab; je Tag gilt die zuletzt eingetragene Änderung.
        assertTrue(DedupKeys.compute("rhythm.rest_day_set", Map.of("v", 1, "day", "2026-12-24", "rest", true)).isEmpty());
        assertTrue(DedupKeys.compute("rhythm.rest_day_set", Map.of("v", 1, "day", "2026-12-24", "rest", false)).isEmpty());
    }

    @Test
    void lehntUnbekannteTypenUndFehlendeFelderAb() {
        assertThrows(IllegalArgumentException.class, () -> DedupKeys.compute("quest.deleted", Map.of()));
        assertThrows(IllegalArgumentException.class,
                () -> DedupKeys.compute("quest.completed", Map.of("questId", "x")));
    }

    @Test
    void nimmtFuerDenSchluesselNurText() {
        // Zahlen schreiben Java und JavaScript verschieden; deshalb gelten nur Textfelder.
        assertThrows(IllegalArgumentException.class,
                () -> DedupKeys.compute("quest.completed", Map.of("questId", 5, "occurrence", "once")));
        assertThrows(IllegalArgumentException.class,
                () -> DedupKeys.compute("quest.completed", Map.of("questId", "", "occurrence", "once")));
    }

    @Test
    void erkenntUuidV7() {
        assertTrue(Ids.isUuidV7(UUID.fromString("0193a5b0-7c00-7000-8000-000000000001")));
        assertTrue(!Ids.isUuidV7(UUID.fromString("3b241101-e2bb-4255-8caf-4136c566a962")));
    }
}
