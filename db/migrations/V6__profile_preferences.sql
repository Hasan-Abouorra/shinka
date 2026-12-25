-- Roadmap-Schritt 8, Teil 2: Einstellungen im Profil (ADR 0030).
-- Welt, Intensität der Gamification und Wochenziel stehen je in einer eigenen Spalte statt in settings:
-- Je Feld gewinnt die letzte Änderung (E9). In settings überschriebe ein Gerät, das ohne Netz ein Wort der
-- Typerkennung lernt, später eine Einstellung, die ein anderes Gerät inzwischen geändert hat (wie V5).
-- NULL heißt jeweils: der Standard der App, also Yoru, Dezent und fünf aktive Tage pro Woche.
ALTER TABLE profiles ADD COLUMN world text CHECK (world IN ('yoru', 'asa', 'sumi'));
ALTER TABLE profiles ADD COLUMN intensity text CHECK (intensity IN ('full', 'subtle', 'off'));
ALTER TABLE profiles ADD COLUMN weekly_target smallint CHECK (weekly_target BETWEEN 1 AND 7);
