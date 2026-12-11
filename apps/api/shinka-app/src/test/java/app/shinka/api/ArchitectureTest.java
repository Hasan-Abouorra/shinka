package app.shinka.api;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Modulgrenzen im Backend (ADR 0010). Die Maven-Module trennen Domäne und Anwendung
 * schon beim Bauen; diese Regeln prüfen zusätzlich die Richtung der Abhängigkeiten
 * innerhalb der Klassen.
 */
class ArchitectureTest {

    private static JavaClasses classes;

    @BeforeAll
    static void importClasses() {
        classes = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages("app.shinka");
    }

    @Test
    void domaeneKenntWederFrameworkNochInfrastruktur() {
        noClasses().that().resideInAPackage("app.shinka.domain..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "org.springframework..",
                        "tools.jackson..",
                        "com.fasterxml..",
                        "com.networknt..",
                        "jakarta..",
                        "java.sql..",
                        "javax.sql..",
                        "org.postgresql..")
                .because("die Fachlogik soll ohne Framework testbar und austauschbar bleiben")
                .check(classes);
    }

    @Test
    void domaeneKenntDieAnwendungNicht() {
        noClasses().that().resideInAPackage("app.shinka.domain..")
                .should().dependOnClassesThat().resideInAPackage("app.shinka.api..")
                .because("Adapter hängen von der Domäne ab, nie umgekehrt")
                .check(classes);
    }

    @Test
    void nurDieSchemaPruefungKenntDieJsonSchemaBibliothek() {
        noClasses().that().resideOutsideOfPackage("app.shinka.api.schema..")
                .should().dependOnClassesThat().resideInAPackage("com.networknt..")
                .because("die Bibliothek steckt hinter dem Port PayloadValidator und bleibt austauschbar")
                .check(classes);
    }

    @Test
    void nurDieKonfigurationKenntDieJdbcAdapter() {
        noClasses().that().resideInAPackage("app.shinka.api..").and().resideOutsideOfPackage("app.shinka.api.config..")
                .should().dependOnClassesThat().resideInAPackage("app.shinka.persistence..")
                .because("Controller und Dienste arbeiten mit den Ports der Domäne (ADR 0016)")
                .check(classes);
    }

    @Test
    void anwendungspaketeHabenKeineZyklen() {
        slices().matching("app.shinka.api.(*)..").should().beFreeOfCycles().check(classes);
    }
}
