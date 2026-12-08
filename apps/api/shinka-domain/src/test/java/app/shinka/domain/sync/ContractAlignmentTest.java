package app.shinka.domain.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Hält die Java-Seite mit den aus TypeScript erzeugten Verträgen gleich
 * ({@code contracts/generated}). Weicht eine Seite ab, schlägt die CI fehl.
 */
class ContractAlignmentTest {

    private static final Path GENERATED = Path.of(
            System.getProperty("shinka.contracts.dir", "../../../contracts/generated"));

    private static Map<String, String> load(String file) throws IOException {
        Properties properties = new Properties();
        try (Reader reader = Files.newBufferedReader(GENERATED.resolve(file), StandardCharsets.UTF_8)) {
            properties.load(reader);
        }
        Map<String, String> result = new TreeMap<>();
        properties.forEach((key, value) -> result.put(key.toString(), value.toString()));
        return result;
    }

    @Test
    void konfliktregelnEntsprechenDemVertrag() throws IOException {
        Map<String, String> java = new TreeMap<>();
        SyncTables.all().forEach((table, policy) -> java.put(table, policy.token()));
        assertEquals(load("sync-policies.properties"), java);
    }

    @Test
    void fachlicheSchluesselEntsprechenDemVertrag() throws IOException {
        assertEquals(load("dedup-keys.properties"), new TreeMap<>(DedupKeys.templates()));
    }

    @Test
    void uploadProtokollEntsprichtDemVertrag() throws IOException {
        Map<String, String> protocol = load("sync-protocol.properties");
        assertEquals(protocol.get("upload.operations"),
                Arrays.stream(OpType.values()).map(Enum::name).collect(Collectors.joining(",")));
        assertEquals(protocol.get("upload.statuses"),
                Arrays.stream(UploadStatus.values()).map(Enum::name).collect(Collectors.joining(",")));
    }

    @Test
    void feldgruppenEntsprechenDemVertrag() throws IOException {
        assertEquals(load("field-groups.properties"), FieldGroups.asProperties());
    }

    @Test
    void stempelregelnEntsprechenDemVertrag() throws IOException {
        Map<String, String> protocol = load("sync-protocol.properties");
        assertEquals(protocol.get("stamps.maxFutureSkewMs"), String.valueOf(FieldStamp.MAX_FUTURE_SKEW_MS));
        assertEquals(protocol.get("stamps.rowKey"), FieldGroups.ROW_KEY);
        assertEquals(protocol.get("stamps.unstampedFields"), String.join(",", FieldGroups.UNSTAMPED));
    }

    @Test
    void stempelSortierenWieInTypeScript() throws IOException {
        List<String> sorted = List.of(load("stamp-examples.properties").get("sorted").split(","));
        for (int index = 0; index < sorted.size(); index++) {
            FieldStamp stamp = FieldStamp.parse(sorted.get(index)).orElseThrow();
            assertEquals(sorted.get(index), stamp.text());
            if (index > 0) {
                FieldStamp previous = FieldStamp.parse(sorted.get(index - 1)).orElseThrow();
                assertTrue(stamp.isNewerThan(previous), previous + " vor " + stamp);
            }
        }
    }
}
