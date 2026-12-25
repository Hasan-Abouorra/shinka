# 0030 Schritt 8, Teil 2: Profil

- Status: festgelegt am 25. Dezember 2026 für Roadmap-Schritt 8, Teil 2, umgesetzt in Pull Request #14. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E27. Keine Entscheidung hier ändert eine freigegebene: Die neuen Einstellungen sind einfache Felder des Profils nach E9 (ADR 0011), wie das Raster in ADR 0028. Offen für Hasan bleibt ein Widerspruch zwischen Konzept und ADR 0023 und 0025 (Punkt 8).
- Grundlage: Konzept, Abschnitte „Informationsarchitektur“ (Profile: Wie soll sich die App verhalten?), „Visuelles System“ (Themes als Welten Yoru, Asa und Sumi) und „Gamification & Progression“ (Intensität in drei Stufen, Wochenrhythmus); Prototyp `Profile.dc.html`; ADR 0027 (Einstellungen kommen mit dem Profil), ADR 0029

## Kontext

ADR 0027 verschob Intensität, Wochenziel und Namen auf das Profil. Die Farben der App stehen seit Schritt 4 fest auf Yoru; Asa und Sumi gibt es nur als Tokens. Abmelden stand bisher unten auf Home.

Das Profil der Datenbank hat `settings` (jsonb) für das Vokabular der Schnellerfassung und seit V5 eine eigene Spalte für das Raster. Je Feld gewinnt die letzte Änderung.

## Entscheidung

### Reihenfolge

1. **Teil 2 bringt das Profil mit Name, Welt, Intensität, Wochenziel und Abmelden.** ADR 0029 hatte dafür auch Benachrichtigungen und Konto vorgesehen. Die Reihenfolge der übrigen Teile, weiter vorläufig:
   - Teil 3 Konto und Daten: Export, Konto löschen, Geräte und Stand des Abgleichs;
   - Teil 4 Explore;
   - Teil 5 Anpassungsvorschläge mit dem Anpassungs-Log;
   - Teil 6 Widgets, Live Activities und Benachrichtigungen. Benachrichtigungen brauchen dieselbe native Einrichtung wie die Live Activities.

### Profil

2. **Eigener Tab „Profile“** am Ende der Navigation, mit dem Symbol aus dem Prototyp. Explore kommt später davor.
3. **Kopf:** Name und „seit N Tagen dabei“. N zählt wie die Episode auf Home ab dem ersten Tag mit einem Eintrag.
4. **Name:** Der Anzeigename lässt sich ändern. Er wird an den Rändern gekürzt, Leerzeichen innen werden zu einem, höchstens 80 Zeichen; leer heißt kein Name. Ohne Namen gilt wie in Progress der Teil der Anmeldung vor dem @. Home grüßt mit dem Namen.
5. **Jede Einstellung in ihrer eigenen Spalte** (Migration V6), nicht in `settings`, aus demselben Grund wie in ADR 0028: Ein Gerät, das ohne Netz ein Wort lernt, überschriebe sonst eine Einstellung eines anderen Geräts.
   - `world`: `yoru`, `asa` oder `sumi`;
   - `intensity`: `full`, `subtle` oder `off`;
   - `weekly_target`: 1 bis 7.

   `NULL` heißt jeweils der Standard: Yoru, Dezent, fünf aktive Tage. Die Datenbank lehnt andere Werte ab. Die App liest Unbekanntes als Standard, damit eine ältere Version mit neueren Werten zurechtkommt.

### Welt

6. **Drei Welten wie im Prototyp:** Yoru (夜, Nachtindigo), Asa (朝, kühles Morgenlicht auf Weiß) und Sumi (墨, Tusche auf Papier).
   - Die Farben stehen beim Laden der App fest. Jedes Gerät merkt sich die Welt des Profils deshalb lokal (`shinka.world`) und liest sie beim Start.
   - Im Browser gilt eine gewählte Welt sofort: Die Seite lädt neu.
   - Auf iOS und Android gilt sie ab dem nächsten Start. Ein Neuladen nur von JavaScript, während Datenbank und Abgleich nativ weiterlaufen, ist dort nicht erprobt.
   - Wählt ein anderes Gerät eine Welt, sagt das Profil „Im Profil steht Asa. Hier gilt sie ab dem nächsten Start der App.“, im Browser mit „Jetzt wechseln“.
   - Der lokale Wert gehört zum Cache der App (`app-cache`, ADR 0012) und verschwindet beim Abmelden; die Anmeldung erscheint wieder in Yoru.
   - Die Statusleiste ist in Asa und Sumi dunkel.
   - Die Farben der Bewertungen „Schwer“ und „Leicht“ der Sprach-Lens standen fest im Code für Yoru. Sie werden Tokens (`caution`, `calm`) mit Werten je Welt, die als Text mindestens 4,5:1 erreichen.

### Intensität

7. **Voll, Dezent oder Aus, Standard Dezent** wie im Konzept:
   - **Aus:** keine XP und keine Stufen.
     - Home: keine Stufen, die Balance der Woche in aktiven Tagen je Bereich, kein Episodentitel (Konzept: Episodentitel ab Dezent).
     - Progress: keine Gesamtstufe und kein Radar; die Bereiche mit aktiven Tagen dieser Woche, der Verlauf in aktiven Tagen pro Woche.
     - Meldungen ohne XP, etwa „Schritt erledigt.“ statt „+20 XP Development“.
     - Klasse, Titel und Erfolge bleiben, wie im Prototyp.
   - **Dezent:** wie bisher.
   - **Voll:** vorerst wie Dezent. Combo-Zähler und Wochen-Arcs kommen mit Explore; die Beschreibung im Profil sagt das.

   Aktiv heißt ein Tag in einem Bereich, wenn es an ihm ein Ereignis dieses Bereichs gab: eine erledigte Quest mit seiner Stat, ein Schritt, ein Satz, eine Karte oder eine Erkenntnis.
8. **Offen für Hasan:** Laut Konzept zeigen erst bei „Voll“ Meldungen XP; bei „Dezent“ sind XP nur in den Details zu sehen. ADR 0023 und 0025 (E20, E22) haben Meldungen wie „+20 XP Development“ aber für alle festgelegt. Dieser Teil ändert das nicht. „Dezent“ zeigt diese Meldungen deshalb weiter. Soll Dezent sie weglassen, ist das eine Änderung an E20 und E22. Beantwortet am 25. Dezember 2026 mit ADR 0036 (E33): Bei „Dezent“ nennen Meldungen standardmäßig keine XP, der Schalter „XP in Meldungen“ blendet sie ein.

### Wochenziel und Konto

9. **Wochenziel** von 1 bis 7 aktiven Tagen pro Woche, mit Minus und Plus. Es gilt für den Wochenrhythmus auf Home und für „Der Beständige“. Ein neues Ziel gilt auch für frühere Wochen, weil die App sie aus Ereignissen rechnet.
10. **Konto:** „Angemeldet als …“ und Abmelden ziehen von Home ins Profil. Ablauf und Rückfragen bleiben wie in ADR 0012.

### Gemeinsame Einstellungen

11. **Ein Provider an der Wurzel der App** liest Intensität, Wochenziel und Welt einmal für alle Screens, auch für die Details einer Quest außerhalb der Tabs. Ohne Konto gelten die Standards; der Baum darunter bleibt derselbe, damit die Navigation beim Anmelden nicht neu beginnt.

### Prüfung

12. **Tests.**
    - Vitest prüft das Lesen der Einstellungen samt Standards, den Anzeigenamen, das Speichern in den eigenen Spalten, aktive Tage je Bereich, Progress bei „Aus“, die Zeile der Sprach-Lens ohne XP und das Wochenziel für „Der Beständige“.
    - Die Tests der Synchronisierung prüfen, dass Abmelden auch die Welt entfernt, und gleichen die Spalten der App mit V6 ab. Die Tokens prüfen den Kontrast von `caution` und `calm` in allen drei Welten.
    - `db/tests/v6_profile_preferences.sql` prüft, dass die Spalten getrennt von `settings` stehen, Unbekanntes abgelehnt wird und `NULL` zurücksetzt.
    - Der Browser-Test `e2e/profile.mjs` prüft mit einem Desktop und einem Smartphone gegen die echten Dienste:
      - das Profil mit Standards und Abmelden statt auf Home;
      - Name und Wochenziel auf beiden Geräten und beim Server;
      - „Aus“ und zurück zu „Dezent“ auf Home und in Progress;
      - Asa auf dem wählenden Gerät sofort, auf dem anderen nach „Jetzt wechseln“;
      - nach dem Abmelden keine Welt im Browser und die Anmeldung in Yoru.
    - Der Android-Ablauf öffnet das Profil und prüft das Wochenziel.
    - Bestehende Tests ändern sich nur dort, wo das Profil sie berührt: Die Löschtests in `packages/sync/test` legen zusätzlich die Welt an und prüfen, dass sie verschwindet; `apps/app/test/home-layout.test.ts` bekommt die neuen Felder des Profils. Die Prüfungen nach dem Abmelden im Browser und auf Android erfassen die Welt ohne Änderung mit, weil sie jeden Wert der App zählen.

## Nicht in diesem Teil

- Export, Konto löschen, Geräte und Stand des Abgleichs (Teil 3).
- Benachrichtigungen (Teil 6) sowie Anpassung durch die App und Anpassungs-Log (Teil 5).
- Combo-Zähler und Wochen-Arcs für „Voll“.
- Ein Wechsel der Welt auf iOS und Android ohne Neustart.

## Folgen

- Wer die Intensität auf einem Gerät ändert, sieht sie nach dem Abgleich auf allen. Die Welt wechselt auf iOS und Android erst mit dem nächsten Start.
- Ein neues Wochenziel kann frühere Wochen nachträglich zu erreichten oder verfehlten machen; Serie und „Der Beständige“ folgen dem.
- Ältere App-Versionen kennen die neuen Spalten nicht und zeigen weiter Yoru, Dezent und fünf Tage.

## Im Code und geprüft durch

- `db/migrations/V6__profile_preferences.sql`, geprüft durch `db/tests/v6_profile_preferences.sql`; `packages/sync/src/tables.ts` und das Löschen in `packages/sync/src/native-local-data.ts` und `web-local-data.ts`, geprüft durch die Tests in `packages/sync/test`.
- App: `apps/app/app/(tabs)/profile.tsx`, `apps/app/src/profile/parts.tsx`, `apps/app/src/profile/labels.ts`, `apps/app/src/account/profile.ts`, `apps/app/src/account/preferences.tsx`, `apps/app/src/ui/theme.ts`, `apps/app/src/ui/world.ts` und `world.web.ts`; die Intensität in Home, Progress und den Lenses. Geprüft durch `apps/app/test/profile.test.ts`, `e2e/profile.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
