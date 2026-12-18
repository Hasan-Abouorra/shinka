package app.shinka.api;

import static org.junit.jupiter.api.Assertions.assertEquals;

import app.shinka.domain.account.AccountStatus;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.Devices;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * Der OpenAPI-Vertrag und die Anwendung beschreiben dieselben Endpunkte: Was Spring anbietet, steht im
 * Vertrag, und was der Vertrag nennt, gibt es. Die Antworten prüfen die HTTP-Tests mit {@link ContractCheck}.
 */
class OpenApiContractTest extends ApiTestSupport {

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mappings;

    @Test
    @SuppressWarnings("unchecked")
    void beschreibtGenauDieEndpunkteDerAnwendung() {
        Set<String> implemented = new TreeSet<>();
        for (RequestMappingInfo info : mappings.getHandlerMethods().keySet()) {
            for (String pattern : info.getPatternValues()) {
                if (pattern.startsWith("/v1/") || pattern.startsWith("/.well-known/")) {
                    for (RequestMethod method : info.getMethodsCondition().getMethods()) {
                        implemented.add(method.toString().toLowerCase(Locale.ROOT) + " " + pattern);
                    }
                }
            }
        }
        Set<String> documented = new TreeSet<>();
        Map<String, Object> paths = (Map<String, Object>) ContractCheck.spec().get("paths");
        for (Map.Entry<String, Object> path : paths.entrySet()) {
            for (String method : ((Map<String, Object>) path.getValue()).keySet()) {
                documented.add(method + " " + path.getKey());
            }
        }
        assertEquals(documented, implemented);
    }

    @Test
    @SuppressWarnings("unchecked")
    void nenntDieselbenZustaendeWieDieDomaene() {
        assertEquals(enumOf("Device", "state"), names(Devices.State.values()));
        assertEquals(enumOf("Device", "revokeReason"), names(DeviceRegistry.RevokeReason.values()));
        assertEquals(enumOf("Account", "status"),
                Arrays.stream(AccountStatus.values()).map(AccountStatus::stored).toList());
    }

    @SuppressWarnings("unchecked")
    private static List<Object> enumOf(String schema, String property) {
        Map<String, Object> properties = (Map<String, Object>) ContractCheck.schema(schema).get("properties");
        return (List<Object>) ((Map<String, Object>) properties.get(property)).get("enum");
    }

    private static List<String> names(Enum<?>[] values) {
        return Arrays.stream(values).map(Enum::name).toList();
    }
}
