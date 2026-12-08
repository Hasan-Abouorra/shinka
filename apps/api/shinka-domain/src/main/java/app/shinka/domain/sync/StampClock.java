package app.shinka.domain.sync;

/**
 * Setzt Stempel, die mehr als {@link FieldStamp#MAX_FUTURE_SKEW_MS} vor der Serverzeit liegen,
 * auf die Serverzeit (E9). So gewinnt ein Gerät mit vorgehender Uhr nicht auf Dauer.
 *
 * <p>Eine Instanz gilt für eine Anfrage: Mehrere zurückgesetzte Stempel bekommen steigende
 * Zähler, damit die Reihenfolge der Änderungen eines Geräts erhalten bleibt. Stempel innerhalb
 * der Abweichung bleiben unverändert; nur für sie hängt das Ergebnis allein von den Stempeln ab.
 */
final class StampClock {

    private final long nowMs;
    private long wallMs;
    private int counter = -1;

    StampClock(long nowMs) {
        this.nowMs = nowMs;
        this.wallMs = nowMs;
    }

    FieldStamp normalize(FieldStamp stamp) {
        if (stamp.wallMs() <= nowMs + FieldStamp.MAX_FUTURE_SKEW_MS) {
            return stamp;
        }
        counter++;
        if (counter > FieldStamp.MAX_COUNTER) {
            wallMs++;
            counter = 0;
        }
        return new FieldStamp(wallMs, counter, stamp.deviceId());
    }
}
