-- Roadmap-Schritt 9, Teil 1: XP in Meldungen (ADR 0036).
-- Bei „Dezent“ nennen Meldungen nach dem Abhaken keine XP, wie es das Konzept vorsieht; wer sie dort sehen will,
-- schaltet „XP in Meldungen“ ein. Eigene Spalte wie in V6, damit je Feld die letzte Änderung gewinnt (E9).
-- NULL heißt der Standard der App: aus. Bei „Voll“ zeigen Meldungen XP immer, bei „Aus“ nie; dort zählt die Spalte nicht.
ALTER TABLE profiles ADD COLUMN xp_toasts boolean;
