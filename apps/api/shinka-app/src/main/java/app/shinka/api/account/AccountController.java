package app.shinka.api.account;

import app.shinka.api.web.ApiErrors;
import app.shinka.domain.account.Account;
import app.shinka.domain.account.AccountExport;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.Optional;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Konto, Export und Löschanfrage (E7, ADR 0007, ADR 0017). */
@RestController
@RequestMapping("/v1/account")
public class AccountController {

    private final CurrentAccount current;
    private final AccountExport export;
    private final AccountProperties properties;
    private final Clock clock;

    public AccountController(CurrentAccount current, AccountExport export, AccountProperties properties, Clock clock) {
        this.current = Objects.requireNonNull(current, "current");
        this.export = Objects.requireNonNull(export, "export");
        this.properties = Objects.requireNonNull(properties, "properties");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** Konto zur Anmeldung; beim ersten Aufruf angelegt. Wiederholungen liefern dasselbe Konto. */
    @PostMapping
    public AccountView signIn(@AuthenticationPrincipal Jwt jwt) {
        Account account = current.signIn(jwt);
        return new AccountView(account.id().toString(), account.status().stored());
    }

    /** Alle eigenen Daten als JSON-Datei; jede Zeile genau einmal, nur aus dem eigenen Konto. */
    @GetMapping("/export")
    public ResponseEntity<String> export(@AuthenticationPrincipal Jwt jwt) {
        String json = current.asActive(jwt, export::export);
        String fileName = "shinka-export-" + LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC) + ".json";
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(fileName).build().toString())
                .body(json);
    }

    /**
     * Löschanfrage: Das Konto ist sofort gesperrt, alle Geräte sind abgemeldet. Endgültig gelöscht wird
     * nach der Frist von der Wartungsaufgabe. Eine Wiederholung liefert denselben Zeitpunkt.
     */
    @DeleteMapping
    public ResponseEntity<?> requestDeletion(@AuthenticationPrincipal Jwt jwt) {
        Optional<Instant> requestedAt = current.requestDeletion(jwt);
        if (requestedAt.isEmpty()) {
            return ApiErrors.problem(HttpStatus.NOT_FOUND, "kein-konto", "Kein Konto",
                    "Zu dieser Anmeldung gibt es kein Konto: Es ist schon gelöscht oder wurde nie angelegt.");
        }
        Instant requested = requestedAt.get();
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(new DeletionView("deletion_requested", requested.toString(),
                requested.plus(properties.deletionGrace()).toString()));
    }

    /** Konto in der Antwort: eigene ID und Status ({@code active} oder {@code deletion_requested}). */
    public record AccountView(String userId, String status) {
    }

    /** Angenommene Löschanfrage: wann gestellt und ab wann die Wartungsaufgabe endgültig löscht. */
    public record DeletionView(String status, String requestedAt, String purgeAfter) {
    }
}
