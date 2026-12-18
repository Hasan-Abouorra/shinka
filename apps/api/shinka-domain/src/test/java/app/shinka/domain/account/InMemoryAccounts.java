package app.shinka.domain.account;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Konten im Speicher für Unit-Tests. */
final class InMemoryAccounts implements AccountStore {

    final Map<UUID, Account> accounts = new LinkedHashMap<>();
    final Map<Identity, UUID> identities = new LinkedHashMap<>();
    final Map<UUID, Instant> deletionRequestedAt = new HashMap<>();
    final Map<UUID, Integer> purgeAttempts = new HashMap<>();
    /** Konten, die gerade ein anderer Lauf löscht, etwa eine zweite Instanz. */
    final Set<UUID> claimedElsewhere = new HashSet<>();
    final Map<UUID, Instant> lastPurgeFailure = new HashMap<>();

    @Override
    public Optional<Account> findByIdentity(Identity identity) {
        return Optional.ofNullable(identities.get(identity)).map(accounts::get);
    }

    @Override
    public Account createWithIdentity(UUID newUserId, Identity identity) {
        UUID existing = identities.get(identity);
        if (existing != null) {
            return accounts.get(existing);
        }
        Account account = new Account(newUserId, AccountStatus.ACTIVE);
        accounts.put(newUserId, account);
        identities.put(identity, newUserId);
        return account;
    }

    @Override
    public Optional<Account> find(UUID userId) {
        return Optional.ofNullable(accounts.get(userId));
    }

    @Override
    public Optional<Instant> requestDeletion(UUID userId, Instant now) {
        if (!accounts.containsKey(userId)) {
            return Optional.empty();
        }
        accounts.computeIfPresent(userId, (id, account) -> new Account(id, AccountStatus.DELETION_REQUESTED));
        return Optional.of(deletionRequestedAt.computeIfAbsent(userId, id -> now));
    }

    @Override
    public boolean claimForPurge(UUID userId) {
        Account account = accounts.get(userId);
        return account != null && !account.active() && !claimedElsewhere.contains(userId);
    }

    @Override
    public List<Identity> identitiesOf(UUID userId) {
        return identities.entrySet().stream().filter(entry -> entry.getValue().equals(userId))
                .map(Map.Entry::getKey).toList();
    }

    @Override
    public List<UUID> dueForPurge(Instant requestedUntil, int limit) {
        Comparator<UUID> lastFailure = Comparator.comparing(lastPurgeFailure::get,
                Comparator.nullsFirst(Comparator.<Instant>naturalOrder()));
        return deletionRequestedAt.entrySet().stream()
                .filter(entry -> !entry.getValue().isAfter(requestedUntil) && accounts.containsKey(entry.getKey()))
                .sorted(Map.Entry.<UUID, Instant>comparingByKey(lastFailure)
                        .thenComparing(Map.Entry.comparingByValue(Comparator.naturalOrder())))
                .limit(limit).map(Map.Entry::getKey).toList();
    }

    @Override
    public boolean purge(UUID userId) {
        Account account = accounts.get(userId);
        if (account == null || account.active()) {
            return false;
        }
        accounts.remove(userId);
        new ArrayList<>(identitiesOf(userId)).forEach(identities::remove);
        deletionRequestedAt.remove(userId);
        purgeAttempts.remove(userId);
        lastPurgeFailure.remove(userId);
        return true;
    }

    @Override
    public void recordPurgeFailure(UUID userId, Instant at) {
        if (accounts.containsKey(userId)) {
            purgeAttempts.merge(userId, 1, Integer::sum);
            lastPurgeFailure.put(userId, at);
        }
    }

    @Override
    public int countPendingDeletions(Instant requestedUntil) {
        return dueForPurge(requestedUntil, Integer.MAX_VALUE).size();
    }
}
