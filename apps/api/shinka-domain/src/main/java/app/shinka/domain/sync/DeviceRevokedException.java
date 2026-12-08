package app.shinka.domain.sync;

import java.util.UUID;

/** Das Gerät ist abgemeldet oder ausgemustert; die API antwortet mit 409. */
public final class DeviceRevokedException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public DeviceRevokedException(UUID deviceId) {
        super("Gerät " + deviceId + " ist abgemeldet und darf nichts mehr hochladen");
    }
}
