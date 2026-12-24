# 0028 Schritt 7, Teil 2: Raster, Abhaken und Tastenkürzel auf Home

- Status: festgelegt am 24. Dezember 2026 für Roadmap-Schritt 7, Teil 2, umgesetzt in Pull Request #12. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E25. Keine Entscheidung hier ändert eine freigegebene: Das Raster ist ein einfaches Feld des Profils nach E9 (ADR 0011), Abhaken und Tastenkürzel folgen E17 und E18 (ADR 0020 und 0021). Punkt 3 ersetzt die festen Spalten aus ADR 0027, Punkt 16.
- Grundlage: Konzept, Abschnitte „UX auf Mobile, Tablet und Desktop“ (Desktop: Raster mit drei Spalten, Widgets in drei Größen; Tastatur zuerst mit J/K, X und F) und „Datenmodell“ (`profiles` mit Einstellungen, je Feld gewinnt die jüngste Änderung); Prototyp `DesktopHome.html` mit „Layout anpassen“; ADR 0027

## Kontext

Teil 1 brachte Home mit Tagesepisode in festen Spalten. Der Prototyp für den Desktop zeigt ein Raster, in dem jedes Widget eine, zwei oder drei Spalten belegt. Mit „Layout anpassen“ verschiebt man Widgets, ändert ihre Größe oder blendet sie aus. Auf Home ließ sich noch nichts abhaken, und die Tastenkürzel gab es nur in den Quests.

Das Profil hat eine Spalte `settings` (jsonb), in der seit ADR 0020 das gelernte Vokabular der Schnellerfassung steht. Weil je Feld die letzte Änderung gewinnt, gilt eine Änderung an `settings` immer für das ganze Objekt.

## Entscheidung

### Raster

1. **Eigene Spalte `profiles.home_layout`** (jsonb, Migration V5), nicht in `settings`.
   - Sonst überschriebe ein Gerät, das ohne Netz ein Wort lernt, später das Raster, das ein anderes Gerät inzwischen geändert hat.
   - `NULL` heißt: das mitgebrachte Raster; ein Raster ist ein Objekt, das prüft die Datenbank.
   - Den Inhalt prüft die App beim Lesen wie das Vokabular: Unbekannte Widgets und Größen bleiben außen vor, fehlende kommen hinten dazu. Ein Schema für den Server braucht es nicht, weil nur die App das Raster liest.
2. **Inhalt:** Reihenfolge aller Widgets, Größe je Widget (S, M oder L) und die ausgeblendeten, mit Version: `{"v":1,"order":[…],"sizes":{…},"hidden":[…]}`.
3. **Zeilen wie in CSS Grid.** Die Widgets füllen in ihrer Reihenfolge Zeilen; passt eines nicht mehr in die laufende Zeile, beginnt es eine neue. Lücken füllt kein späteres Widget auf, damit die Reihenfolge stimmt.
   - Desktop (drei Spalten): S belegt eine Spalte, M zwei, L drei.
   - Tablet (zwei Spalten): L belegt beide, S und M eine.
   - Smartphone: eine Spalte in der Reihenfolge des Rasters.
   - Die Breiten rechnet Home aus der gemessenen Breite, damit Spalten über alle Zeilen fluchten.
4. **Mitgebracht:** die Reihenfolge aus Teil 1 (Hauptquest, Nebenquests, Wochenrhythmus, Balance, Termine, Stufen) mit den Größen M, S, S, M, S, M. Auf dem Desktop ergibt das drei volle Zeilen, auf dem Smartphone die Reihenfolge des Prototyps.
5. **Anpassen nur auf dem Desktop,** wo das Raster drei Spalten hat, wie im Prototyp.
   - „Layout anpassen“ oben rechts; unter jedem Widget dann „Nach vorn“, „Nach hinten“, „Größe S/M/L“ und „Ausblenden“; „Fertig“ beendet das Anpassen.
   - Verschieben tauscht mit dem nächsten sichtbaren Widget; am Rand ist der Knopf gesperrt. Die Größe geht reihum S, M, L.
   - „Standard wiederherstellen“ setzt das Raster auf `NULL` zurück und steht nur da, wenn es etwas zurückzusetzen gibt.
   - Jede Änderung speichert sofort, auch ohne Netz.
   - Beim Anpassen stehen auch Widgets ohne Inhalt da, etwa „Heute keine weiteren Quests“, damit man sie verschieben kann.
6. **Ausgeblendet** gilt auf allen Geräten. Eine Leiste „Ausgeblendet: Stufen einblenden“ steht dann oben auf Home, auch auf dem Smartphone, damit man ein Widget überall zurückholen kann.
7. **Anheften** kommt mit der Reihenfolge, die sich selbst anpasst (Konzept, Adaptives System). Solange die App nichts von selbst verschiebt, hätte ein Anheften keine Wirkung.

### Abhaken auf Home

8. **Hauptquest** mit einem Knopf „Abhaken“ unter der Karte, **Nebenquests** mit einem Haken links in der Zeile wie in der Liste. Abhaken wirkt wie in der Liste (E17):
   - eine einmalige Quest ist erledigt, eine wiederkehrende springt auf ihren nächsten Termin;
   - das Ereignis bringt XP;
   - die tägliche Quest einer Sprache hakt sich selbst ab, Home sagt das statt abzuhaken.
   - Eine Meldung unten nennt, was geschah, etwa „Erledigt: Steuer abgeben“ oder „Erledigt. Nächster Termin morgen.“
   - Die nächste Quest rückt nach. Wieder öffnen geht in den Quests, unter „Erledigt“.

### Tastenkürzel

9. **Im Browser auf Tablet und Desktop**, solange Home vorn ist und die Befehlspalette zu:
   - J und K wählen unter den Quests, die Home zeigt, Hauptquest zuerst;
   - X hakt die gewählte ab, und die Auswahl geht an die Quest, die nachrückt;
   - F startet 25 Minuten Fokus für die gewählte und öffnet sie, damit die Uhr zu sehen ist; läuft schon eine Session, sagt Home das;
   - Enter öffnet die gewählte, Escape hebt die Auswahl auf.
   - Die gewählte Quest ist markiert wie in der Liste. Unter der Begrüßung steht „J / K wählen, X hakt ab, F startet Fokus, Enter öffnet“.

### Prüfung

10. **Tests.**
    - Vitest prüft Lesen und Schreiben des Rasters, Verschieben samt Rand und Ausgeblendetem, Größen, Ausblenden, die Zeilen für eine, zwei und drei Spalten, die Breiten und das Speichern in der eigenen Spalte samt Zurücksetzen. Der Test der Synchronisierung hält die Spalten der App gleich mit der Migration.
    - `db/tests/v5_home_layout.sql` prüft, dass ein Raster ein Objekt ist, getrennt von den Einstellungen, und sich mit `NULL` zurücksetzen lässt.
    - Der Browser-Test `e2e/home-layout.mjs` prüft mit einem Desktop und einem Smartphone gegen die echten Dienste:
      - das Raster aus drei Spalten und dass nur der Desktop anpassen kann;
      - Abhaken auf Home mit Ereignis beim Server;
      - J, K, X und F;
      - Verschieben, Größe und Ausblenden beim Server, nach dem Neuladen und auf dem Smartphone;
      - Einblenden auf dem Smartphone und „Standard wiederherstellen“.
    - Der Emulator-Ablauf erfasst auf Home eine Quest und hakt sie dort ab; `e2e/android/run.sh` prüft sie samt Ereignis in PostgreSQL.
    - Geänderte bestehende Tests: `e2e/home.mjs` prüft das Raster auf dem Desktop jetzt als Zeilen (Hauptquest M neben Rhythmus S, Termine darunter) statt als feste Spalten. `apps/app/test/home.test.ts` prüft statt der festen Spalten, dass das Raster jedes Widget genau einmal zeigt. Keiner prüft weniger als vorher.

## Nicht in diesem Teil

- Anheften und eine Reihenfolge, die sich selbst anpasst; Systemhinweise.
- Schritte der Hauptquest direkt auf Home abhaken, wie im Prototyp für Dev-Quests, und Nebenquests als eigene Karten je Lens.
- Ziehen mit der Maus, um Widgets zu verschieben; „Nach vorn“ und „Nach hinten“ gehen auch mit der Tastatur.
- Anpassen auf Tablet und Smartphone.

## Folgen

- Ändern zwei Geräte das Raster ohne Netz, gilt nach dem Abgleich das spätere als Ganzes.
- Lernt die Schnellerfassung ein Wort, bleibt das Raster unberührt, und umgekehrt.
- Wer auf dem Desktop ein Widget ausblendet, sieht es auch auf dem Smartphone nicht mehr, bis er es dort oder am Desktop einblendet.
- Ältere App-Versionen kennen die Spalte nicht und zeigen weiter ihr festes Home.

## Im Code und geprüft durch

- `db/migrations/V5__home_layout.sql`, geprüft durch `db/tests/v5_home_layout.sql`; `packages/sync/src/tables.ts`, geprüft durch den Abgleich mit der Migration in `packages/sync/test`.
- App: `apps/app/src/home/layout.ts`, `apps/app/src/home/widgets.tsx`, `apps/app/src/account/profile.ts` und `apps/app/app/(tabs)/index.tsx`; geprüft durch `apps/app/test/home-layout.test.ts`, `apps/app/test/home.test.ts`, `e2e/home-layout.mjs`, `e2e/home.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
