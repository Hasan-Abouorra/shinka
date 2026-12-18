package app.shinka.api.device;

import app.shinka.api.account.CurrentAccount;
import app.shinka.api.web.ApiErrors;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.Devices;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.BiPredicate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Geräteverwaltung (E13, ADR 0015, ADR 0017): eigene Geräte mit Ablaufdatum, ein Gerät entfernen
 * oder dieses Gerät abmelden. Fremde Geräte sind nie sichtbar; ein Versuch ergibt 404.
 */
@RestController
@RequestMapping("/v1/devices")
public class DeviceController {

    private final CurrentAccount current;
    private final Devices devices;

    public DeviceController(CurrentAccount current, DeviceRegistry registry) {
        this.current = Objects.requireNonNull(current, "current");
        this.devices = new Devices(registry);
    }

    @GetMapping
    public List<DeviceView> list(@AuthenticationPrincipal Jwt jwt) {
        return current.asActive(jwt, devices::list).stream().map(DeviceView::of).toList();
    }

    /** Ein anderes Gerät entfernen, etwa ein verlorenes. Wiederholungen ändern nichts. */
    @DeleteMapping("/{deviceId}")
    public ResponseEntity<?> remove(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID deviceId) {
        return revoke(jwt, deviceId, devices::remove);
    }

    /** Dieses Gerät abmelden; die App sichert vorher, was noch nicht übertragen ist (ADR 0012). */
    @PostMapping("/{deviceId}/sign-out")
    public ResponseEntity<?> signOut(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID deviceId) {
        return revoke(jwt, deviceId, devices::signOut);
    }

    private ResponseEntity<?> revoke(Jwt jwt, UUID deviceId, BiPredicate<UUID, UUID> action) {
        Boolean known = current.asActive(jwt, userId -> action.test(userId, deviceId));
        if (!Boolean.TRUE.equals(known)) {
            return ApiErrors.problem(HttpStatus.NOT_FOUND, "geraet-unbekannt", "Gerät unbekannt",
                    "Dieses Konto hat kein solches Gerät.");
        }
        return ResponseEntity.noContent().build();
    }

    /** Gerät in der Liste; {@code expiresAt} fehlt bei abgemeldeten, {@code revokeReason} bei aktiven. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record DeviceView(String deviceId, String state, String lastSeenAt, String expiresAt, String revokeReason) {

        static DeviceView of(Devices.DeviceStatus device) {
            return new DeviceView(device.deviceId().toString(), device.state().name(), text(device.lastSeenAt()),
                    text(device.expiresAt()), device.revokeReason() == null ? null : device.revokeReason().name());
        }

        private static String text(Instant instant) {
            return instant == null ? null : instant.toString();
        }
    }
}
