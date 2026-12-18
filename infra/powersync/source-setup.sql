-- Bereitet die Quelldatenbank für PowerSync vor (ADR 0018). Einmal je Umgebung nach den Migrationen,
-- als Besitzer der Tabellen; die Rolle für die Replikation legt der Betrieb an, mit dem Attribut
-- REPLICATION. Aufruf: psql -v replication_role=<rolle> -f infra/powersync/source-setup.sql
--
-- Die Publikation nennt jede Tabelle, die PowerSync lesen muss: die Tabellen der Sync Streams und
-- users, weil die Streams nur Daten aktiver Konten ausliefern. Ein Test hält sie mit
-- sync/sync-config.yaml gleich. Wer eine Tabelle zu den Streams hinzufügt, ergänzt sie hier mit
-- ALTER PUBLICATION powersync ADD TABLE ... und in den Rechten unten.
CREATE PUBLICATION powersync FOR TABLE
    users, profiles, devices, campaigns, missions, quests, quest_items, notes, events;

GRANT USAGE ON SCHEMA public TO :"replication_role";
GRANT SELECT ON TABLE
    users, profiles, devices, campaigns, missions, quests, quest_items, notes, events
    TO :"replication_role";
