# 0036 Schritt 9, Teil 1: XP in Meldungen

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #21. Hasan hat am 25. Dezember 2026 entschieden: Bei „Dezent“ nennen Meldungen standardmäßig keine XP, ein Schalter in den Einstellungen blendet sie ein. Die übrigen Punkte sind nach seiner Anweisung vom 24. Dezember 2026 entschieden, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen. Zusammen gelten sie als E33. Das ändert E20 (ADR 0023) und E22 (ADR 0025) und beantwortet ADR 0030, Punkt 8.
- Grundlage: Konzept, Abschnitt „Gamification & Progression“ (Intensität in drei Stufen); ADR 0023 (Meldung „+20 XP Development“), ADR 0025 (Meldung „+15 XP Knowledge“), ADR 0022 (Meldung „+5 XP Fitness“), ADR 0030, Punkte 7 und 8

## Kontext

Laut Konzept ist „Dezent“ der Standard: XP sind in den Details sichtbar, ein Level-up erscheint als kleines Systemfenster. Erst „Voll“ ergänzt XP-Meldungen. Die Meldungen nach dem Abhaken wurden aber in Schritt 5 und 6 festgelegt, bevor es die Stufen im Profil gab, und nennen XP für alle, etwa „+20 XP Development“. ADR 0030, Punkt 8 hat das offen gelassen, weil eine Änderung E20 und E22 berührt.

## Entscheidung

1. **Bei „Dezent“ nennen Meldungen nach dem Abhaken standardmäßig keine XP.** Sie bestätigen nur, was geschah: „Schritt erledigt.“, „Satz erledigt.“, „Erkenntnis festgehalten.“, „Erkenntnis gelöscht.“ Die XP zählen trotzdem und stehen weiter in den Details, auf Home und in Progress.
2. **Der Schalter „XP in Meldungen“** im Profil, im Abschnitt „Gamification“ direkt unter der Intensität, blendet sie bei „Dezent“ ein: „+20 XP Development“, „+5 XP Fitness“, „+15 XP Knowledge“, „Schritt erledigt; seine XP gab es schon.“ und „Erkenntnis gelöscht; ihre XP bleiben.“ Er steht nur bei „Dezent“: „Voll“ nennt XP in Meldungen immer, wie im Konzept, „Aus“ nie.
3. **Der Schalter gilt für das Konto,** wie die Intensität: eine eigene Spalte `profiles.xp_toasts` (Migration V8), damit je Feld die letzte Änderung gewinnt (E9). `NULL` heißt der Standard, also aus. Ältere App-Versionen kennen die Spalte nicht und nennen weiter XP wie bisher.
4. **Was keine Meldung ist, bleibt:** Hinweise in den Details wie „jeder bringt beim ersten Abhaken 20 XP“, die Zeile der Sprach-Lens („1 Bewertung heute · +2 XP Languages“), die Balance auf Home und Progress zeigen XP ab „Dezent“ wie bisher. Bestleistungen meldet die Fitness-Lens unverändert ohne XP.
5. **Die Beschreibung von „Voll“** im Profil nennt den Unterschied: „Wie Dezent, dazu XP in jeder Meldung und ein Combo-Zähler beim Üben von Karten.“
6. **Tests:**
   - Vitest für das Lesen des Schalters und die Regel „Voll immer, Dezent mit Schalter, Aus nie“ samt Standard eines neuen Profils.
   - Eine SQL-Prüfung für V8.
   - Im Browser-Test des Profils: Schalter nur bei „Dezent“, zuerst aus, eingeschaltet auf dem anderen Gerät und beim Server.
   - Die Browser-Tests der Dev- und Wissens-Lens schalten „XP in Meldungen“ ein und prüfen die Meldungen mit XP wie bisher. Der Browser-Test der Fitness-Lens und der Android-Ablauf prüfen den Standard ohne XP.

## Folgen

- E20 und E22 gelten mit dieser Einschränkung: Ihre Meldungen mit XP erscheinen bei „Voll“ oder mit dem Schalter.
- Meldungen bei „Dezent“ sind ruhiger; wer die Zahlen sofort sehen will, schaltet sie ein oder wählt „Voll“.
- Sync, Export und Kontolöschung nehmen die Spalte ohne weitere Änderung mit: Die Sync Streams lesen `SELECT *`, die API liest die Spalten aus der Datenbank.
