package app.shinka.domain.sync;

import java.util.function.Supplier;

/**
 * Klammer um eine einzelne Operation einer Anfrage. Scheitert sie, wird nur sie zurückgenommen;
 * was die Anfrage vorher geschrieben hat, bleibt. In PostgreSQL ist das ein Sicherungspunkt
 * innerhalb der Transaktion der Anfrage.
 */
public interface OperationBoundary {

    <T> T run(Supplier<T> work);

    /** Ohne Datenbank, etwa in Unit-Tests: führt die Arbeit einfach aus. */
    OperationBoundary DIRECT = new OperationBoundary() {
        @Override
        public <T> T run(Supplier<T> work) {
            return work.get();
        }
    };
}
