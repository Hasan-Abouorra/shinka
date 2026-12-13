package app.shinka.api.maintenance;

import app.shinka.api.account.AccountDeletion;
import app.shinka.api.account.AccountProperties;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Wartungsaufgaben (E7, E13, ADR 0015, ADR 0017), in dieser Reihenfolge: Geräte nach 180 Tagen ohne
 * Kontakt ausmustern, Geräte nach 150 Tagen warnen, alte Löschvermerke entfernen, gescheiterte
 * Kontolöschungen wiederholen. Ausgemusterte Geräte halten danach keine Vermerke mehr fest.
 *
 * <p>Die Aufgaben in SQL laufen je in einer eigenen Transaktion unter einer Advisory-Sperre von
 * PostgreSQL, damit zwei Instanzen nicht dieselbe gleichzeitig ausführen. Kontolöschungen sind ohnehin
 * wiederholbar und laufen je Konto in einer eigenen Transaktion ({@link AccountDeletion}). Das Protokoll
 * nennt Anzahlen, keine Inhalte (E10). Die 180-Tage-Regel hängt nicht an diesen Läufen: Kontakt und
 * Upload prüfen sie selbst.
 */
@Component
public class MaintenanceJobs {

    private static final Logger LOG = LoggerFactory.getLogger(MaintenanceJobs.class);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final AccountDeletion accountDeletion;
    private final int purgeBatchSize;

    public MaintenanceJobs(JdbcTemplate jdbc, TransactionTemplate transactions, AccountDeletion accountDeletion,
            AccountProperties accounts) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
        this.transactions = Objects.requireNonNull(transactions, "transactions");
        this.accountDeletion = Objects.requireNonNull(accountDeletion, "accountDeletion");
        this.purgeBatchSize = accounts.purgeBatchSize();
    }

    /** Ergebnis eines Laufs; {@code null} bei einer Aufgabe, die gerade eine andere Instanz ausführt. */
    public record Report(Integer retiredDevices, Integer warnedDevices, Integer purgedTombstones,
            AccountDeletion.Report accounts) {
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
        AccountDeletion.Report accounts = accountDeletion.purgePending(purgeBatchSize);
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
