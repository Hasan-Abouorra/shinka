package app.shinka.domain.sync;

/**
 * Ein Speicher lehnt eine einzelne Operation ab, etwa weil eine Prüfung der Datenbank nicht
 * erfüllt ist. Die Operation wird {@link UploadStatus#REJECTED}; die übrigen laufen weiter,
 * weil {@link OperationBoundary} nur sie zurücknimmt.
 *
 * <p>Der Grund nennt nur Namen von Prüfungen, Tabellen oder Spalten, nie Werte (E10, ADR 0012).
 */
public final class StoreRejection extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public StoreRejection(String reason) {
        super(reason);
    }

    public String reason() {
        return getMessage();
    }
}
