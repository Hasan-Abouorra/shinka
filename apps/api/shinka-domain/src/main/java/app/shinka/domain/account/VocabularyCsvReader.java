package app.shinka.domain.account;

import java.util.UUID;

/** Liest die Vokabeln eines Kontos als CSV-Text, in fester Reihenfolge (ADR 0017, Punkt 9; ADR 0024). */
@FunctionalInterface
public interface VocabularyCsvReader {

    String exportCsv(UUID userId);
}
