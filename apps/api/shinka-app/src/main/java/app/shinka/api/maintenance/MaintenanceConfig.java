package app.shinka.api.maintenance;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Schaltet die geplanten Wartungsaufgaben ein; {@code shinka.maintenance.cron: "-"} schaltet sie ab. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
public class MaintenanceConfig {
}
