package app.shinka.persistence;

import java.sql.Connection;
import java.sql.SQLException;

/**
 * Liefert die Verbindung der laufenden Transaktion. Die Adapter öffnen, bestätigen und schließen
 * sie nie selbst; das tut, wer die Transaktion führt: in der API Spring, in Tests der Test.
 */
@FunctionalInterface
public interface ConnectionSource {

    Connection current() throws SQLException;
}
