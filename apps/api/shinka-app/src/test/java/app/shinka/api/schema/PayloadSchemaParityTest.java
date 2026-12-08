package app.shinka.api.schema;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.json.JsonMapper;

/**
 * Paritätstest Java-Seite (Anforderung R2): Der Validator im Backend muss jede
 * Beispiel-Nutzlast so bewerten wie Zod und Ajv in contracts/test/parity.test.ts.
 * Beide Seiten lesen dieselben Dateien aus contracts/fixtures. Die Nutzlasten laufen
 * als Maps durch {@link JsonSchemaPayloadValidator#validate(String, Object)}, also
 * denselben Weg wie beim Upload.
 */
class PayloadSchemaParityTest {

    private static final String FIXTURE_LOCATION = "classpath*:contracts/fixtures/*.json";
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final JsonSchemaPayloadValidator validator = new JsonSchemaPayloadValidator();

    @Test
    void jedesSchemaHatBeispieleUndJedesBeispielEinSchema() {
        assertEquals(new TreeSet<>(validator.schemaIds()), fixtures().keySet());
    }

    @Test
    void jedesSchemaHatGueltigeUndUngueltigeBeispiele() {
        fixtures().forEach((schemaId, fixture) -> {
            assertFalse(list(fixture.get("valid")).isEmpty(), schemaId + " ohne gültige Beispiele");
            assertFalse(list(fixture.get("invalid")).isEmpty(), schemaId + " ohne ungültige Beispiele");
        });
    }

    @TestFactory
    Stream<DynamicTest> gueltigeBeispieleWerdenAngenommen() {
        return fixtures().entrySet().stream().flatMap(entry -> {
            String schemaId = entry.getKey();
            List<Object> valid = list(entry.getValue().get("valid"));
            return IntStream.range(0, valid.size()).mapToObj(index -> DynamicTest.dynamicTest(
                    schemaId + ": gültiges Beispiel " + index,
                    () -> assertEquals(Optional.empty(), validator.validate(schemaId, valid.get(index)))));
        });
    }

    @TestFactory
    Stream<DynamicTest> ungueltigeBeispieleWerdenAbgelehnt() {
        return fixtures().entrySet().stream().flatMap(entry -> {
            String schemaId = entry.getKey();
            return list(entry.getValue().get("invalid")).stream().map(item -> {
                Map<String, Object> invalidCase = map(item);
                return DynamicTest.dynamicTest(
                        schemaId + ": " + invalidCase.get("why"),
                        () -> assertTrue(validator.validate(schemaId, invalidCase.get("payload")).isPresent()));
            });
        });
    }

    @Test
    void unbekanntesSchemaGiltAlsNichtUnterstuetzteVersion() {
        Optional<String> problem = validator.validate("quest.dev.v99", Map.of("v", 99));
        assertTrue(problem.isPresent());
        assertTrue(problem.get().contains("quest.dev.v99"));
    }

    private static SortedMap<String, Map<String, Object>> fixtures() {
        SortedMap<String, Map<String, Object>> result = new TreeMap<>();
        try {
            for (Resource resource : new PathMatchingResourcePatternResolver().getResources(FIXTURE_LOCATION)) {
                String name = resource.getFilename();
                if (name == null) {
                    continue;
                }
                try (InputStream input = resource.getInputStream()) {
                    result.put(name.substring(0, name.length() - ".json".length()), map(MAPPER.readValue(input, Map.class)));
                }
            }
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
        if (result.isEmpty()) {
            throw new IllegalStateException("Keine Beispiel-Nutzlasten unter " + FIXTURE_LOCATION);
        }
        return result;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object value) {
        return (List<Object>) value;
    }
}
