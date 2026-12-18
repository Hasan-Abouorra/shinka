package app.shinka.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.json.JsonMapper;

/**
 * Gleicht Antworten mit dem OpenAPI-Vertrag ab ({@code contracts/generated/openapi.json}, erzeugt aus
 * {@code contracts/openapi/shinka-api.yaml}): Pflichtfelder, keine unbekannten Felder, Typen und
 * erlaubte Werte. Kein vollständiger Validator, aber genug, damit Code und Vertrag nicht auseinanderlaufen.
 */
public final class ContractCheck {

    private static final Map<String, Object> SPEC = load();

    private ContractCheck() {
    }

    public static Map<String, Object> spec() {
        return SPEC;
    }

    /** Prüft einen Wert gegen ein benanntes Schema aus {@code components.schemas}. */
    public static void assertConforms(Object value, String schemaName) {
        check(value, schema(schemaName), schemaName);
    }

    /** Prüft einen Wert gegen ein Schema, etwa eine Liste von Elementen. */
    public static void assertConformsToArrayOf(Object value, String itemSchemaName) {
        assertTrue(value instanceof List, itemSchemaName + "[]: erwartet ein Array");
        for (Object item : (List<?>) value) {
            assertConforms(item, itemSchemaName);
        }
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> schema(String name) {
        Map<String, Object> components = (Map<String, Object>) SPEC.get("components");
        Map<String, Object> schemas = (Map<String, Object>) components.get("schemas");
        Map<String, Object> schema = (Map<String, Object>) schemas.get(name);
        assertNotNull(schema, "Schema fehlt im Vertrag: " + name);
        return schema;
    }

    @SuppressWarnings("unchecked")
    private static void check(Object value, Map<String, Object> schema, String path) {
        if (schema.containsKey("$ref")) {
            String ref = (String) schema.get("$ref");
            check(value, schema(ref.substring(ref.lastIndexOf('/') + 1)), path);
            return;
        }
        if (schema.containsKey("enum")) {
            assertTrue(((List<Object>) schema.get("enum")).contains(value), path + ": Wert nicht im Vertrag erlaubt");
        }
        String type = (String) schema.get("type");
        if (type == null) {
            return;
        }
        switch (type) {
            case "object" -> {
                assertTrue(value instanceof Map, path + ": erwartet ein Objekt");
                Map<String, Object> object = (Map<String, Object>) value;
                Map<String, Object> properties = (Map<String, Object>) schema.getOrDefault("properties", Map.of());
                for (Object required : (List<Object>) schema.getOrDefault("required", List.of())) {
                    assertTrue(object.containsKey(required), path + ": Pflichtfeld fehlt: " + required);
                }
                Object additional = schema.get("additionalProperties");
                for (Map.Entry<String, Object> entry : object.entrySet()) {
                    Map<String, Object> property = (Map<String, Object>) properties.get(entry.getKey());
                    if (property != null) {
                        check(entry.getValue(), property, path + "." + entry.getKey());
                    } else if (Boolean.FALSE.equals(additional)) {
                        fail(path + ": Feld nicht im Vertrag: " + entry.getKey());
                    } else if (additional instanceof Map) {
                        check(entry.getValue(), (Map<String, Object>) additional, path + "." + entry.getKey());
                    }
                }
            }
            case "array" -> {
                assertTrue(value instanceof List, path + ": erwartet ein Array");
                Map<String, Object> items = (Map<String, Object>) schema.get("items");
                List<Object> elements = (List<Object>) value;
                if (schema.containsKey("minItems")) {
                    assertTrue(elements.size() >= ((Number) schema.get("minItems")).intValue(), path + ": zu wenige Elemente");
                }
                for (int index = 0; index < elements.size() && items != null; index++) {
                    check(elements.get(index), items, path + "[" + index + "]");
                }
            }
            case "string" -> assertTrue(value instanceof String, path + ": erwartet Text");
            case "integer" -> assertTrue(value instanceof Integer || value instanceof Long, path + ": erwartet eine ganze Zahl");
            case "boolean" -> assertTrue(value instanceof Boolean, path + ": erwartet true oder false");
            default -> assertEquals("bekannt", type, path + ": Typ im Prüfer nicht vorgesehen");
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> load() {
        try (InputStream input = ContractCheck.class.getResourceAsStream("/contracts/generated/openapi.json")) {
            assertNotNull(input, "contracts/generated/openapi.json fehlt im Klassenpfad (pnpm contracts:export)");
            return JsonMapper.builder().build().readValue(input, Map.class);
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }
}
