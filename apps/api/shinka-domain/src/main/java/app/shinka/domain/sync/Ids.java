package app.shinka.domain.sync;

import java.util.UUID;

/** IDs entstehen auf dem Gerät als UUIDv7 (RFC 9562). */
public final class Ids {

    private Ids() {
    }

    public static boolean isUuidV7(UUID id) {
        return id != null && id.version() == 7 && id.variant() == 2;
    }
}
