package app.shinka.domain.sync;

import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Stempel einer Feldänderung (E9, ADR 0011): hybride Uhr in Millisekunden, Zähler und Geräte-ID.
 *
 * <p>Die Textform {@code WWWWWWWWWWWWWWW-CCCCC-<geräte-id>} hat feste Breite. Deshalb ergibt der
 * Textvergleich dieselbe Reihenfolge wie {@link #compareTo}: erst Wanduhr, dann Zähler, dann
 * Geräte-ID als Tie-Breaker. Muss {@code packages/core/src/hlc.ts} entsprechen.
 */
public record FieldStamp(long wallMs, int counter, String deviceId) implements Comparable<FieldStamp> {

    public static final int MAX_COUNTER = 99_999;
    public static final long MAX_WALL_MS = 999_999_999_999_999L;
    /** Stempel, die weiter vor der Serverzeit liegen, setzt der Server zurück. Vertrag: {@code stamps.maxFutureSkewMs}. */
    public static final long MAX_FUTURE_SKEW_MS = 5 * 60 * 1000L;

    private static final String DEVICE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    private static final Pattern TEXT = Pattern.compile("([0-9]{15})-([0-9]{5})-(" + DEVICE + ")");
    private static final Pattern DEVICE_ID = Pattern.compile(DEVICE);

    public FieldStamp {
        if (wallMs < 0 || wallMs > MAX_WALL_MS) {
            throw new IllegalArgumentException("Wanduhr außerhalb des Bereichs: " + wallMs);
        }
        if (counter < 0 || counter > MAX_COUNTER) {
            throw new IllegalArgumentException("Zähler außerhalb des Bereichs: " + counter);
        }
        Objects.requireNonNull(deviceId, "deviceId");
        if (!DEVICE_ID.matcher(deviceId).matches()) {
            throw new IllegalArgumentException("Geräte-ID ist keine kleingeschriebene UUID");
        }
    }

    /** Liest die Textform; alles andere, auch Großbuchstaben oder Leerzeichen, ergibt nichts. */
    public static Optional<FieldStamp> parse(Object value) {
        if (!(value instanceof String text)) {
            return Optional.empty();
        }
        Matcher match = TEXT.matcher(text);
        if (!match.matches()) {
            return Optional.empty();
        }
        return Optional.of(new FieldStamp(Long.parseLong(match.group(1)), Integer.parseInt(match.group(2)), match.group(3)));
    }

    public String text() {
        return String.format(Locale.ROOT, "%015d-%05d-%s", wallMs, counter, deviceId);
    }

    @Override
    public int compareTo(FieldStamp other) {
        int byWall = Long.compare(wallMs, other.wallMs);
        if (byWall != 0) {
            return byWall;
        }
        int byCounter = Integer.compare(counter, other.counter);
        return byCounter != 0 ? byCounter : deviceId.compareTo(other.deviceId);
    }

    public boolean isNewerThan(FieldStamp other) {
        return compareTo(other) > 0;
    }

    @Override
    public String toString() {
        return text();
    }
}
