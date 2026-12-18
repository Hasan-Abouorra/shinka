package app.shinka.api.web;

/** Die Anfrage verletzt den Vertrag, etwa ohne Geräte-ID oder mit zu vielen Operationen (API: 400). */
public final class InvalidRequestException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public InvalidRequestException(String detail) {
        super(detail);
    }
}
