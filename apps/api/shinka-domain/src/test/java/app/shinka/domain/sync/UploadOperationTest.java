package app.shinka.domain.sync;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import org.junit.jupiter.api.Test;

/** Keine Inhalte in Logs oder Fehlermeldungen (E10, ADR 0012). */
class UploadOperationTest {

    @Test
    void nenntInDerTextformNurSpaltennamen() {
        UploadOperation operation = new UploadOperation(OpType.PATCH, "notes", UploadProcessorTest.uuidV7(),
                Map.of("body", "Gespräch mit der Ärztin über Rückenschmerzen", "field_versions", Map.of("body", "x")));
        String text = operation.toString();
        assertTrue(text.contains("body") && text.contains("notes"), text);
        assertFalse(text.contains("Ärztin"), text);
        assertFalse(text.contains("Rückenschmerzen"), text);
    }
}
