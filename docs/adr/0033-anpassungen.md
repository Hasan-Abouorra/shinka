# 0033 Schritt 8, Teil 5: Anpassungen

- Status: festgelegt am 25. Dezember 2026 für Roadmap-Schritt 8, Teil 5, umgesetzt in Pull Request #17. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E30. Keine Entscheidung hier ändert eine freigegebene: Das Anpassungs-Log ist eine Tabelle mit Feldern nach E9 (ADR 0011), wie es die Sync-Regel für `adaptations` seit Schritt 1 vorsieht, und die Regeln setzen um, was das Konzept unter „Personalisierung“ beschreibt.
- Grundlage: Konzept, Abschnitte „Personalisierung“ (Signale, Leitplanken, Transparenz, Datenschutz) und „Architektur“ (Personalisierungs-Engine); Prototyp `Profile.dc.html` (Anpassung durch die App, Anpassungs-Log); ADR 0024 (tägliche Quest einer Sprache), ADR 0032, Punkt 1

## Kontext

Laut Konzept lernt SHINKA aus der Nutzung: Regeln aus Signal, Bedingung, Wirkung und Erklärtext laufen lokal beim Start und einmal am Tag und schreiben Vorschläge ins Anpassungs-Log. Eine Anpassung setzt mindestens 14 Tage Daten und ein stabiles Muster voraus, angeheftete Einstellungen ändert keine Regel, und für Anpassungen gilt: nur vorschlagen, automatisch mit Hinweis oder gar nicht. Jede lässt sich mit ihrem Grund nachlesen und einzeln zurücknehmen.

Das Konzept nennt sieben Signale. Die App zeichnet bisher keine Nutzungssignale wie Ansichtswahl, Öffnungszeiten oder Verschiebungen auf. Zwei Signale lassen sich aus vorhandenen Daten lesen: wiederholt angelegte Quests und die Zielerreichung einer Sprache.

## Entscheidung

### Reihenfolge

1. **Teil 5 bringt die Anpassungen:** Regeln, Anpassungs-Log und die Einstellung „Anpassung durch die App“. Die Herausforderungen in Explore, Combo-Zähler und Wochen-Arcs folgen in Teil 6, Widgets, Live Activities und Benachrichtigungen in Teil 7. Version 1 hat damit sieben Teile. So bleibt jeder Teil klein; Wochen-Arcs leitet das Konzept aus Kampagnen ab, die die App noch nicht anzeigt.

### Einstellung und Log im Profil

2. **„Anpassung durch die App“** mit drei Stufen wie im Prototyp, in einer eigenen Spalte des Profils (`profiles.adaptation_mode`, Migration V7):
   - „Nur vorschlagen“ ist der Standard, weil das Konzept Anpassungen zuerst vorschlägt;
   - „Automatisch mit Hinweis“: Die Anpassung greift sofort, mit Markierung und Rückgängig;
   - „Aus“: Die Regeln laufen nicht. Aktive Anpassungen bleiben, bis man sie zurücknimmt.
3. **Anpassungs-Log** unter der Einstellung, die neuesten zuerst, mit Zahl der aktiven. Jeder Eintrag nennt, wann er entstand, Status, was sich ändert, den Grund und die Datenbasis. Je nach Status: „Übernehmen“ und „Ablehnen“ bei Vorschlägen, „Rückgängig“ und „Anheften“ bei aktiven, „Wieder aktivieren“ bei zurückgenommenen. Abgelehnte Einträge bieten keinen Knopf; nach 30 Tagen darf die Regel neu vorschlagen (Punkt 9). Darunter „Alle Anpassungen zurücksetzen“ mit Rückfrage; das nimmt alle aktiven zurück, auch angeheftete. Ein zurückgenommener Eintrag ist nicht mehr angeheftet, wie im Prototyp.

### Daten

4. **Tabelle `adaptations`** (Migration V7), synchronisiert wie die übrigen Tabellen, je Feld gewinnt die letzte Änderung: Regel, Ziel (Quest oder Sprache), Status (`suggested`, `active`, `declined`, `undone`), Titel, Grund, Datenbasis, die Änderung mit altem und neuem Wert, angeheftet, entschieden am. Löschvermerke wie bei allen Tabellen (ADR 0015); mit dem Konto verschwindet sie.
5. **Zwei Geräte können denselben Vorschlag anlegen.** Einträge mit gleicher Regel und gleichem Ziel gelten als einer: Das Log zeigt die jüngste Entscheidung, sonst den neuesten Vorschlag, und eine Entscheidung gilt für alle Einträge, die das Gerät kennt. Hat ein Gerät entschieden, bevor der doppelte Vorschlag des anderen ankam, bleibt so die Entscheidung sichtbar.

### Regeln

6. **Die Regeln laufen lokal**, erst nach dem ersten Abgleich, damit ein neues Gerät nicht mit halben Daten rechnet: beim Start der App, an jedem neuen Tag und nach einem Wechsel der Einstellung. Nie bei „Aus“, und erst, wenn das Konto mindestens 14 Tage Daten hat: vom ersten Tag mit einem Ereignis oder einer Quest bis heute, beide Tage eingeschlossen. Ein Durchlauf liest alles frisch aus der lokalen Datenbank, auch die Einstellung.
7. **Wiederholte Muster:** Eine Quest mit demselben Titel wurde in mindestens drei der letzten vier Wochen neu angelegt und wiederholt sich nicht. Vorschlag: Die jüngste offene wird wöchentlich wiederkehrend, am Wochentag ihres Termins oder ihres Anlegens. Ohne Termin beginnt die Wiederholung am nächsten solchen Wochentag, heute eingeschlossen, wie bei „jeden Montag“ in der Schnellerfassung. Wann eine Quest angelegt wurde, sagt ihre UUIDv7: der Zeitpunkt auf dem Gerät, nicht der Ankunft beim Server. Gleich ist ein Titel ohne Rücksicht auf Groß- und Kleinschreibung und Leerzeichen am Rand.
8. **Zielerreichung einer Sprache:** Eine Sprache mit mindestens zwei neuen Karten am Tag; in den sieben Tagen bis gestern an mindestens fünf Tagen geübt (Bewerten oder Wiedererkennen einer Karte), aber die tägliche Quest höchstens zweimal erledigt (ADR 0024: Sie erledigt sich, sobald das Tagesziel erreicht ist). Vorschlag: neue Karten pro Tag auf zwei Drittel senken, gerundet und mindestens eine.
9. **Leitplanken:** Ein Ziel mit einer angehefteten Anpassung fasst keine Regel mehr an. Nach einem „Ablehnen“ schlägt dieselbe Regel für dasselbe Ziel 30 Tage nichts vor; eine zurückgenommene schlägt sie nicht von selbst wieder vor.

### Wirkung

10. **Übernehmen** schreibt den neuen Wert (die Wiederholung der Quest, neue Karten pro Tag) und setzt den Eintrag auf aktiv; als alten Wert merkt es sich, was unmittelbar davor galt. **Rückgängig** schreibt den alten Wert zurück, solange das Feld noch den neuen hat; hat man es inzwischen selbst geändert, bleibt die eigene Änderung, und der Eintrag sagt das. Hat man einem Termin inzwischen eine Uhrzeit gegeben, bleibt auch sein Tag, denn eine Uhrzeit braucht einen Tag (V1). **Wieder aktivieren** schreibt den neuen Wert erneut.
11. **„Warum sehe ich das?“:** Am angepassten Element steht für Vorschläge und aktive Anpassungen eine Markierung mit Grund, Datenbasis und den passenden Knöpfen: in den Details der Quest beim Termin und in der Sprach-Lens.

### Tests

12. Vitest für beide Regeln, Leitplanken, Zusammenfassen gleicher Einträge, Wirkung und Rückgängig; eine SQL-Prüfung für V7; ein Browser-Test mit zwei Geräten, in der CI gegen die echte API; im Android-Ablauf die Einstellung im Profil, geprüft beim Server.

## Folgen

- Weitere Signale aus dem Konzept (Ansichtswahl, Fokuszeiten, Verschiebungen, Funktionsnutzung, Quest-Typen) brauchen eine lokale Aufzeichnung der Nutzung, verdichtet zu Wochenwerten; sie folgen mit eigenen Regeln.
- Die Regeln sind Code, keine Daten; eine neue Regel braucht ein Update der App.
- Eine Umgebung, die vor V7 eingerichtet wurde, nimmt `adaptations` in die Publikation von PowerSync auf (`infra/powersync/source-setup.sql`).
