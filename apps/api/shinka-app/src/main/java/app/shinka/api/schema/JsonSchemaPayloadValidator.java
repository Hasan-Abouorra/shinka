package app.shinka.api.schema;

import app.shinka.domain.sync.PayloadValidator;
import com.networknt.schema.InputFormat;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Prüft Nutzlasten gegen die aus Zod exportierten JSON Schemas (Anforderung R2).
 * Die Schemas kommen beim Bauen aus {@code contracts/schemas} in den Klassenpfad;
 * ein Schema, das hier fehlt, gilt als nicht unterstützte Version.
 */
@Component
public class JsonSchemaPayloadValidator implements PayloadValidator {

    static final String SCHEMA_LOCATION = "classpath*:contracts/schemas/*.schema.json";
    private static final String SUFFIX = ".schema.json";

    private final Map<String, Schema> schemas;
    private final JsonMapper mapper;

    public JsonSchemaPayloadValidator() {
        this(loadSchemas(), JsonMapper.builder().build());
    }

    JsonSchemaPayloadValidator(Map<String, Schema> schemas, JsonMapper mapper) {
        this.schemas = Map.copyOf(schemas);
        this.mapper = mapper;
    }

    static Map<String, Schema> loadSchemas() {
        SchemaRegistry registry = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12);
        Map<String, Schema> result = new HashMap<>();
        try {
            for (Resource resource : new PathMatchingResourcePatternResolver().getResources(SCHEMA_LOCATION)) {
                String name = resource.getFilename();
                if (name == null || !name.endsWith(SUFFIX)) {
                    continue;
                }
                try (InputStream input = resource.getInputStream()) {
                    result.put(name.substring(0, name.length() - SUFFIX.length()), registry.getSchema(input));
                }
            }
        } catch (IOException exception) {
            throw new UncheckedIOException("JSON Schemas konnten nicht geladen werden", exception);
        }
        if (result.isEmpty()) {
            throw new IllegalStateException("Keine JSON Schemas unter " + SCHEMA_LOCATION);
        }
        return result;
    }

    public Set<String> schemaIds() {
        return schemas.keySet();
    }

    @Override
    public Optional<String> validate(String schemaId, Object payload) {
        return validateJson(schemaId, mapper.writeValueAsString(payload));
    }

    /** Prüft eine Nutzlast, die schon als JSON-Text vorliegt. */
    public Optional<String> validateJson(String schemaId, String json) {
        Schema schema = schemas.get(schemaId);
        if (schema == null) {
            return Optional.of("Unbekanntes oder nicht mehr unterstütztes Schema " + schemaId);
        }
        var errors = schema.validate(json, InputFormat.JSON);
        if (errors.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(errors.stream().map(Object::toString).collect(Collectors.joining("; ")));
    }
}
