package app.shinka.domain.account;

import java.util.ArrayList;
import java.util.List;

/** Anmeldedienst im Speicher: Er kennt jede Identität, bis sie gelöscht ist, und kann ausfallen. */
final class FakeIdentityProvider implements IdentityProviderAdmin {

    final List<Identity> deleted = new ArrayList<>();
    boolean unavailable;

    @Override
    public boolean exists(Identity identity) {
        failIfUnavailable();
        return !deleted.contains(identity);
    }

    @Override
    public void deleteUser(Identity identity) {
        failIfUnavailable();
        if (!deleted.contains(identity)) {
            deleted.add(identity);
        }
    }

    private void failIfUnavailable() {
        if (unavailable) {
            throw new IllegalStateException("Anmeldedienst nicht erreichbar");
        }
    }
}
