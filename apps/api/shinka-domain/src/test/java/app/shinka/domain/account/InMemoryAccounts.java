package app.shinka.domain.account;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Konten im Speicher für Unit-Tests. */
final class InMemoryAccounts implements AccountStore {

    final Map<UUID, Account> accounts = new LinkedHashMap<>();
    final Map<Identity, UUID> identities = new LinkedHashMap<>();
    final Map<UUID, Instant> deletionRequestedAt = new HashMap<>();
    final Map<UUID, Integer> purgeAttempts = new HashMap<>();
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
    public Instant requestDeletion(UUID userId, Instant now) {
        accounts.computeIfPresent(userId, (id, account) -> new Account(id, AccountStatus.DELETION_REQUESTED));
        return deletionRequestedAt.computeIfAbsent(userId, id -> now);
    }

    @Override
    public List<Identity> identitiesOf(UUID userId) {
        return identities.entrySet().stream().filter(entry -> entry.getValue().equals(userId))
                .map(Map.Entry::getKey).toList();
    }

    @Override
    public List<UUID> dueForPurge(Instant requestedUntil, int limit) {
        return deletionRequestedAt.entrySet().stream()
                .filter(entry -> !entry.getValue().isAfter(requestedUntil) && accounts.containsKey(entry.getKey()))
                .sorted(Map.Entry.comparingByValue(Comparator.naturalOrder()))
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
