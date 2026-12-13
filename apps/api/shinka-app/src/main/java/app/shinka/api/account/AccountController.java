package app.shinka.api.account;

import app.shinka.api.web.ApiErrors;
import app.shinka.domain.account.Account;
import app.shinka.domain.account.AccountExport;
import app.shinka.domain.account.Accounts;
import java.time.Clock;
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
    private final AccountDeletion deletion;
    private final Clock clock;

    public AccountController(CurrentAccount current, AccountExport export, AccountDeletion deletion, Clock clock) {
        this.current = Objects.requireNonNull(current, "current");
        this.export = Objects.requireNonNull(export, "export");
        this.deletion = Objects.requireNonNull(deletion, "deletion");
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
     * Löschanfrage ohne Frist und ohne Widerruf (ADR 0017): Das Konto ist sofort gesperrt, alle Geräte sind
     * abgemeldet, und die endgültige Löschung beginnt in derselben Anfrage. Scheitert der Anmeldedienst,
     * bleibt das Konto gesperrt und die Wartungsaufgabe versucht es erneut ({@code deletion_requested}).
     * Den Export bietet die App vorher an; danach gibt es nichts mehr zu exportieren.
     */
    @DeleteMapping
    public ResponseEntity<?> requestDeletion(@AuthenticationPrincipal Jwt jwt) {
        Optional<Accounts.DeletionRequest> request = current.requestDeletion(jwt);
        if (request.isEmpty()) {
            return ApiErrors.problem(HttpStatus.NOT_FOUND, "kein-konto", "Kein Konto",
                    "Zu dieser Anmeldung gibt es kein Konto: Es ist schon gelöscht oder wurde nie angelegt.");
        }
        String status = switch (deletion.purgeNow(request.get().userId())) {
            // NOT_REQUESTED: Ein gleichzeitiger Lauf hat das Konto schon gelöscht.
            case PURGED, NOT_REQUESTED -> "deleted";
            // IN_PROGRESS: Ein gleichzeitiger Lauf löscht es gerade; scheitert er, bleibt die Löschanfrage.
            case RETRY_LATER, IN_PROGRESS -> "deletion_requested";
        };
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(new DeletionView(status, request.get().requestedAt().toString()));
    }

    /** Konto in der Antwort: eigene ID und Status ({@code active} oder {@code deletion_requested}). */
    public record AccountView(String userId, String status) {
    }

    /** Angenommene Löschanfrage: {@code deleted} oder, wenn noch ein Versuch aussteht, {@code deletion_requested}. */
    public record DeletionView(String status, String requestedAt) {
    }
}
