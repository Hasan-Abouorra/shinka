-- Bereitet die Quelldatenbank für PowerSync vor (ADR 0018). Einmal je Umgebung nach den Migrationen,
-- als Besitzer der Tabellen; die Rolle für die Replikation legt der Betrieb an, mit dem Attribut
-- REPLICATION. Aufruf: psql -v replication_role=<rolle> -f infra/powersync/source-setup.sql
--
-- Die Publikation nennt jede Tabelle, die PowerSync lesen muss: die Tabellen der Sync Streams und
-- users, weil die Streams nur Daten aktiver Konten ausliefern. Ein Test hält sie mit
-- sync/sync-config.yaml gleich. Wer eine Tabelle zu den Streams hinzufügt, ergänzt sie hier mit
-- ALTER PUBLICATION powersync ADD TABLE ... und in den Rechten unten. Eine Umgebung, die vor V3 eingerichtet
-- wurde, nimmt die fünf Tabellen des Sprachmoduls (languages, vocab_templates, vocab_entries, cards,
-- review_logs) mit ALTER PUBLICATION in die Publikation auf und gibt der Rolle das Leserecht darauf. Eine
-- Umgebung, die vor V4 eingerichtet wurde, macht dasselbe für note_links (Wissens-Lens, ADR 0025), eine vor
-- V7 für adaptations (Anpassungs-Log, ADR 0033).
CREATE PUBLICATION powersync FOR TABLE
    users, profiles, devices, campaigns, missions, quests, quest_items, notes, events,
    languages, vocab_templates, vocab_entries, cards, review_logs, note_links, adaptations;

GRANT USAGE ON SCHEMA public TO :"replication_role";
GRANT SELECT ON TABLE
    users, profiles, devices, campaigns, missions, quests, quest_items, notes, events,
    languages, vocab_templates, vocab_entries, cards, review_logs, note_links, adaptations
    TO :"replication_role";
