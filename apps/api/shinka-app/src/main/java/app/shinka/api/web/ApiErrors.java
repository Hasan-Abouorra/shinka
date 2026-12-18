package app.shinka.api.web;

import app.shinka.domain.account.UnknownIdentityException;
import app.shinka.domain.sync.AccountLockedException;
import app.shinka.domain.sync.DeviceRevokedException;
import java.net.URI;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Fehler als Problem Details nach RFC 9457. Der Typ ist eine relative URI, an der die App den Fall
 * erkennt; die Texte enthalten keine Werte aus der Anfrage (E10). Fehler von Spring MVC, etwa ein
 * unlesbarer Body, behandelt die Basisklasse ebenfalls als Problem Details. Eingaben prüfen die
 * Controller ausdrücklich ({@link InvalidRequestException}); jede andere Ausnahme ist ein Fehler des
 * Servers und bleibt ein 500.
 */
@RestControllerAdvice
public class ApiErrors extends ResponseEntityExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiErrors.class);
    static final String RETRY_AFTER_SECONDS = "30";

    @ExceptionHandler(AccountLockedException.class)
    ResponseEntity<ProblemDetail> accountLocked(AccountLockedException error) {
        return problem(HttpStatus.FORBIDDEN, "konto-gesperrt", "Konto gesperrt",
                "Für dieses Konto liegt eine Löschanfrage vor. Es kann nichts mehr synchronisieren oder exportieren.");
    }

    @ExceptionHandler(DeviceRevokedException.class)
    ResponseEntity<ProblemDetail> deviceRevoked(DeviceRevokedException error) {
        return problem(HttpStatus.CONFLICT, "geraet-abgemeldet", "Gerät abgemeldet",
                "Das Gerät ist abgemeldet oder nach 180 Tagen ohne Kontakt abgelaufen. Die App sichert noch nicht "
                        + "übertragene Änderungen, meldet sich mit einer neuen Geräte-ID an und lädt alles neu.");
    }

    @ExceptionHandler(UnknownIdentityException.class)
    ResponseEntity<ProblemDetail> unknownIdentity(UnknownIdentityException error) {
        return problem(HttpStatus.UNAUTHORIZED, "anmeldung-unbekannt", "Anmeldung unbekannt",
                "Der Anmeldedienst kennt diese Anmeldung nicht mehr, etwa nach einer Kontolöschung.");
    }

    @ExceptionHandler(InvalidRequestException.class)
    ResponseEntity<ProblemDetail> invalidRequest(InvalidRequestException error) {
        return problem(HttpStatus.BAD_REQUEST, "anfrage-ungueltig", "Anfrage ungültig", error.getMessage());
    }

    /**
     * Ein benötigter Dienst, etwa der Anmeldedienst, antwortet nicht. Nichts wurde angelegt oder geändert;
     * {@code Retry-After} sagt der App, wann sie es erneut versuchen kann (ADR 0017).
     */
    @ExceptionHandler(ServiceUnavailableException.class)
    ResponseEntity<ProblemDetail> serviceUnavailable(ServiceUnavailableException error) {
        LOG.warn("Dienst nicht verfügbar: {}", error.getMessage());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
                .body(detail(HttpStatus.SERVICE_UNAVAILABLE, "dienst-nicht-erreichbar", "Dienst nicht erreichbar",
                        "Die Anmeldung ist gerade nicht möglich, weil ein benötigter Dienst nicht antwortet. "
                                + "Es wurde nichts angelegt. Bitte in einer halben Minute erneut versuchen."));
    }

    /** Problem Details mit relativem Typ {@code /probleme/<type>}. */
    public static ResponseEntity<ProblemDetail> problem(HttpStatus status, String type, String title, String detail) {
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(detail(status, type, title, detail));
    }

    private static ProblemDetail detail(HttpStatus status, String type, String title, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setType(URI.create("/probleme/" + type));
        problem.setTitle(title);
        return problem;
    }
}
