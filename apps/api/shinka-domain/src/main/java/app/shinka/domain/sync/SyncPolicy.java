package app.shinka.domain.sync;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.Set;

/**
 * Konfliktregel einer Tabelle (Anforderung R1, ADR 0005). Dieselben Regeln stehen
 * in {@code packages/core/src/sync-policy.ts}; ein Vertragstest hält beide gleich.
 */
public enum SyncPolicy {
    /** Einfache Felder: letzter Schreiber gewinnt je Feld, eine Löschung gewinnt. */
    FIELDS_LWW("fields-lww", EnumSet.allOf(OpType.class)),
    /** Ereignisse: nur anhängen, nie ändern oder löschen. */
    APPEND_ONLY("append-only", EnumSet.of(OpType.PUT)),
    /** Nur der Server schreibt, Geräte lesen. */
    SERVER_MANAGED("server-managed", EnumSet.noneOf(OpType.class)),
    /** Abgeleitete Werte nur auf dem Gerät, nie synchronisiert. */
    LOCAL_ONLY("local-only", EnumSet.noneOf(OpType.class));

    private final String token;
    private final Set<OpType> allowedOperations;

    SyncPolicy(String token, Set<OpType> allowedOperations) {
        this.token = token;
        this.allowedOperations = Set.copyOf(allowedOperations);
    }

    /** Schreibweise im Vertrag, etwa {@code append-only}. */
    public String token() {
        return token;
    }

    public boolean allows(OpType operation) {
        return allowedOperations.contains(operation);
    }

    public static SyncPolicy fromToken(String token) {
        return Arrays.stream(values())
                .filter(policy -> policy.token.equals(token))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unbekannte Konfliktregel: " + token));
    }
}
