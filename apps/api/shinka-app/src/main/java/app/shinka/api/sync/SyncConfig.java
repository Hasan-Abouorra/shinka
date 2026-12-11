package app.shinka.api.sync;

import app.shinka.domain.sync.AccountGate;
import app.shinka.domain.sync.DeviceRegistry;
import app.shinka.domain.sync.EventStore;
import app.shinka.domain.sync.OperationBoundary;
import app.shinka.domain.sync.PayloadValidator;
import app.shinka.domain.sync.RowStore;
import app.shinka.domain.sync.StampCorrections;
import app.shinka.domain.sync.SyncTokens;
import app.shinka.domain.sync.TombstoneStore;
import app.shinka.domain.sync.UploadErrorLog;
import app.shinka.domain.sync.UploadPorts;
import app.shinka.domain.sync.UploadProcessor;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Upload, Wiederherstellen und Sync-Tokens (ADR 0002, ADR 0011, ADR 0015). */
@Configuration(proxyBeanMethods = false)
public class SyncConfig {

    @Bean
    SyncTokenSigner syncTokenSigner(SyncProperties properties) {
        return SyncTokenSigner.fromProperties(properties);
    }

    @Bean
    SyncTokens syncTokens(AccountGate accounts, DeviceRegistry devices, SyncTokenSigner signer, Clock clock,
            SyncProperties properties) {
        return new SyncTokens(accounts, devices, signer, clock, properties.tokenLifetime());
    }

    @Bean
    UploadProcessor uploadProcessor(RowStore rows, TombstoneStore tombstones, EventStore events,
            PayloadValidator payloads, UploadErrorLog errors, DeviceRegistry devices, AccountGate accounts,
            StampCorrections corrections, OperationBoundary boundary, Clock clock) {
        return new UploadProcessor(new UploadPorts(rows, tombstones, events, payloads, errors, devices, accounts,
                corrections, boundary), clock);
    }
}
