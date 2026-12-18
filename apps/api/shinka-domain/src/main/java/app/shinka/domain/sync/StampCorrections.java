package app.shinka.domain.sync;

import java.util.Optional;
import java.util.UUID;

/**
 * Festgehaltene Korrekturen von Stempeln aus der Zukunft (E9-Auflage, ADR 0011). Derselbe ursprüngliche
 * Stempel bekommt immer dieselbe Korrektur, damit ein wiederholter Upload denselben Stand ergibt.
 * Jede Korrektur bleibt nachvollziehbar: Konto, Tabelle, Zeile, vorher, nachher, Zeitpunkt.
 */
public interface StampCorrections {

    /** Korrektur, die dieser ursprüngliche Stempel schon bekommen hat. */
    Optional<FieldStamp> find(UUID userId, FieldStamp original);

    /** Jüngste Korrektur eines Geräts, damit spätere Korrekturen danach sortieren. */
    Optional<FieldStamp> latestFor(UUID userId, String deviceId);

    /** Hält die Korrektur fest; mehrfach dieselbe ist erlaubt und ändert nichts. */
    void record(Correction correction);

    record Correction(UUID userId, String table, UUID rowId, FieldStamp original, FieldStamp corrected) {
    }
}
