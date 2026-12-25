-- Roadmap-Schritt 10: Kaltstart mit Onboarding (ADR 0041).
-- Die Antwort eines Kontos auf die Karte „Willkommen“: `done` nach dem Einrichten, `later` nach „Später“ oder
-- „Überspringen“. NULL heißt noch keine Antwort; dann zeigt Home die Karte, solange es keine Quest gibt.
-- Eigene Spalte wie in V6, damit je Feld die letzte Änderung gewinnt (E9).
ALTER TABLE profiles ADD COLUMN onboarding text CHECK (onboarding IN ('done', 'later'));
