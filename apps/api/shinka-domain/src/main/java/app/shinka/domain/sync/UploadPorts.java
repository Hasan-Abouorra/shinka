package app.shinka.domain.sync;

import java.util.Objects;

/** Alles, was der {@link UploadProcessor} von außen braucht, gebündelt. */
public record UploadPorts(
        RowStore rows,
        TombstoneStore tombstones,
        EventStore events,
        PayloadValidator payloads,
        UploadErrorLog errors,
        DeviceRegistry devices,
        AccountGate accounts,
        StampCorrections corrections,
        OperationBoundary boundary) {

    public UploadPorts {
        Objects.requireNonNull(rows, "rows");
        Objects.requireNonNull(tombstones, "tombstones");
        Objects.requireNonNull(events, "events");
        Objects.requireNonNull(payloads, "payloads");
        Objects.requireNonNull(errors, "errors");
        Objects.requireNonNull(devices, "devices");
        Objects.requireNonNull(accounts, "accounts");
        Objects.requireNonNull(corrections, "corrections");
        Objects.requireNonNull(boundary, "boundary");
    }
}
