package app.shinka.domain.sync;

import java.util.Objects;
import java.util.UUID;

/**
 * Begrenzt Stempel, die mehr als {@link FieldStamp#MAX_FUTURE_SKEW_MS} vor der Serverzeit liegen
 * (E9 mit Auflage, ADR 0011). Nur der Stempel ändert sich, nie der Inhalt.
 *
 * <ul>
 *   <li>Stempel im zulässigen Bereich bleiben unverändert.</li>
 *   <li>Hat derselbe ursprüngliche Stempel schon eine Korrektur, gilt sie wieder: Ein wiederholter
 *       Upload ergibt denselben Stand, auch wenn er viel später ankommt.</li>
 *   <li>Sonst gilt die Serverzeit, aber immer nach der jüngsten Korrektur desselben Geräts. So bleibt
 *       die Reihenfolge seiner Änderungen erhalten, auch über Anfragen hinweg.</li>
 *   <li>Jede Korrektur wird festgehalten.</li>
 * </ul>
 */
final class StampClock {

    private final long nowMs;
    private final UUID userId;
    private final StampCorrections corrections;

    StampClock(long nowMs, UUID userId, StampCorrections corrections) {
        this.nowMs = nowMs;
        this.userId = Objects.requireNonNull(userId, "userId");
        this.corrections = Objects.requireNonNull(corrections, "corrections");
    }

    FieldStamp normalize(FieldStamp stamp, String table, UUID rowId) {
        if (stamp.wallMs() <= nowMs + FieldStamp.MAX_FUTURE_SKEW_MS) {
            return stamp;
        }
        FieldStamp corrected = corrections.find(userId, stamp).orElseGet(() -> next(stamp.deviceId()));
        corrections.record(new StampCorrections.Correction(userId, table, rowId, stamp, corrected));
        return corrected;
    }

    private FieldStamp next(String deviceId) {
        FieldStamp candidate = new FieldStamp(nowMs, 0, deviceId);
        return corrections.latestFor(userId, deviceId)
                .filter(latest -> !candidate.isNewerThan(latest))
                .map(StampClock::successor)
                .orElse(candidate);
    }

    static FieldStamp successor(FieldStamp stamp) {
        return stamp.counter() < FieldStamp.MAX_COUNTER
                ? new FieldStamp(stamp.wallMs(), stamp.counter() + 1, stamp.deviceId())
                : new FieldStamp(stamp.wallMs() + 1, 0, stamp.deviceId());
    }
}
