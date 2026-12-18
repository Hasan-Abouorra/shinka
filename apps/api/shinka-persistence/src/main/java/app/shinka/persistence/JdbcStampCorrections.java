package app.shinka.persistence;

import app.shinka.domain.sync.FieldStamp;
import app.shinka.domain.sync.StampCorrections;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** Korrigierte Zeitstempel in {@code stamp_corrections} (E9-Auflage). */
public final class JdbcStampCorrections implements StampCorrections {

    private final ConnectionSource connections;

    public JdbcStampCorrections(ConnectionSource connections) {
        this.connections = Objects.requireNonNull(connections, "connections");
    }

    @Override
    public Optional<FieldStamp> find(UUID userId, FieldStamp original) {
        return single("SELECT corrected_stamp FROM stamp_corrections WHERE user_id = ? AND original_stamp = ? LIMIT 1",
                userId, original.text());
    }

    @Override
    public Optional<FieldStamp> latestFor(UUID userId, String deviceId) {
        return single("SELECT max(corrected_stamp) FROM stamp_corrections WHERE user_id = ? AND device_id = ?",
                userId, UUID.fromString(deviceId));
    }

    @Override
    public void record(Correction correction) {
        String sql = "INSERT INTO stamp_corrections (user_id, original_stamp, table_name, row_id, device_id, corrected_stamp) "
                + "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING";
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, correction.userId());
            statement.setString(2, correction.original().text());
            statement.setString(3, correction.table());
            statement.setObject(4, correction.rowId());
            statement.setObject(5, UUID.fromString(correction.original().deviceId()));
            statement.setString(6, correction.corrected().text());
            statement.executeUpdate();
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Korrektur festhalten");
        }
    }

    private Optional<FieldStamp> single(String sql, UUID userId, Object key) {
        try (PreparedStatement statement = connections.current().prepareStatement(sql)) {
            statement.setObject(1, userId);
            statement.setObject(2, key);
            try (ResultSet rows = statement.executeQuery()) {
                return rows.next() ? Optional.ofNullable(rows.getString(1)).flatMap(FieldStamp::parse) : Optional.empty();
            }
        } catch (SQLException error) {
            throw SqlErrors.translate(error, "Korrektur lesen");
        }
    }
}
