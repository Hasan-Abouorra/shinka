package app.shinka.domain.sync;

import java.util.UUID;
import java.util.random.RandomGenerator;

/** IDs entstehen auf dem Gerät als UUIDv7 (RFC 9562). */
public final class Ids {

    private Ids() {
    }

    public static boolean isUuidV7(UUID id) {
        return id != null && id.version() == 7 && id.variant() == 2;
    }

    /**
     * Neue UUIDv7 für Zeilen, die der Server anlegt, etwa Konten oder abgelehnte Operationen:
     * 48 Bit Millisekunden, Version 7, 74 Bit Zufall.
     */
    public static UUID newUuidV7(long unixMillis, RandomGenerator random) {
        if (unixMillis < 0 || unixMillis >= 1L << 48) {
            throw new IllegalArgumentException("Zeitpunkt passt nicht in 48 Bit: " + unixMillis);
        }
        long most = (unixMillis << 16) | 0x7000L | (random.nextLong() & 0x0FFFL);
        long least = 0x8000_0000_0000_0000L | (random.nextLong() & 0x3FFF_FFFF_FFFF_FFFFL);
        return new UUID(most, least);
    }
}
