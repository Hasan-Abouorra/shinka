package app.shinka.api.maintenance;

import app.shinka.api.account.AccountProperties;
import app.shinka.domain.account.AccountPurge;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Wartungsaufgaben (E7, E13, ADR 0015, ADR 0017), in dieser Reihenfolge: Geräte nach 180 Tagen ohne
 * Kontakt ausmustern, Geräte nach 150 Tagen warnen, alte Löschvermerke entfernen, Konten mit
 * Löschanfrage endgültig löschen. Ausgemusterte Geräte halten danach keine Vermerke mehr fest.
 *
 * <p>Jede Aufgabe läuft in einer eigenen Transaktion unter einer Advisory-Sperre von PostgreSQL, damit
 * zwei Instanzen nicht dieselbe Aufgabe gleichzeitig ausführen. Das Protokoll nennt nur Anzahlen,
 * keine IDs oder Inhalte (E10). Die 180-Tage-Regel hängt nicht an diesen Läufen: Kontakt und Upload
 * prüfen sie selbst.
 */
@Component
public class MaintenanceJobs {

    private static final Logger LOG = LoggerFactory.getLogger(MaintenanceJobs.class);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final AccountPurge accountPurge;
    private final int purgeBatchSize;

    public MaintenanceJobs(JdbcTemplate jdbc, TransactionTemplate transactions, AccountPurge accountPurge,
            AccountProperties accounts) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
        this.transactions = Objects.requireNonNull(transactions, "transactions");
        this.accountPurge = Objects.requireNonNull(accountPurge, "accountPurge");
        this.purgeBatchSize = accounts.purgeBatchSize();
    }

    /** Ergebnis eines Laufs; {@code null} bei einer Aufgabe, die gerade eine andere Instanz ausführt. */
    public record Report(Integer retiredDevices, Integer warnedDevices, Integer purgedTombstones,
            AccountPurge.Result accounts) {
    }

    @Scheduled(cron = "${shinka.maintenance.cron}", zone = "UTC")
    public void scheduled() {
        Report report = runAll();
        LOG.info("Wartung: {} Geräte ausgemustert, {} gewarnt, {} Löschvermerke entfernt, Konten {}",
                report.retiredDevices(), report.warnedDevices(), report.purgedTombstones(), report.accounts());
    }

    public Report runAll() {
        Integer retired = count("retire_inactive_devices", "SELECT retire_inactive_devices()");
        Integer warned = count("mark_expiring_devices", "SELECT count(*)::integer FROM mark_expiring_devices()");
        Integer tombstones = count("purge_tombstones", "SELECT purge_tombstones()");
        AccountPurge.Result accounts = transactions.execute(status ->
                locked("account_purge") ? accountPurge.run(purgeBatchSize) : null);
        return new Report(retired, warned, tombstones, accounts);
    }

    private Integer count(String job, String sql) {
        return transactions.execute(status -> locked(job) ? jdbc.queryForObject(sql, Integer.class) : null);
    }

    /** Sperre bis zum Ende der Transaktion; {@code false}, wenn eine andere Instanz sie hält. */
    private boolean locked(String job) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT pg_try_advisory_xact_lock(hashtext(?))", Boolean.class,
                "shinka.maintenance." + job));
    }
}
