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
