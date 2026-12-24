# 0027 Schritt 7, Teil 1: Home mit Tagesepisode

- Status: festgelegt am 24. Dezember 2026 für Roadmap-Schritt 7, Teil 1, umgesetzt in Pull Request #11. Hasan hat am 24. Dezember 2026 angewiesen, ohne Rückfragen weiterzuarbeiten und bei jeder Wahl die empfohlene Möglichkeit zu nehmen. So sind alle Punkte hier entschieden; sie gelten damit als E24. Keine Entscheidung hier ändert eine freigegebene: Der Rasttag ist ein neues Ereignis nach E5 (ADR 0005), der Wochenrhythmus nutzt die Regeln aus Schritt 1, das Raster folgt den Bildschirmklassen aus E18 (ADR 0021).
- Grundlage: Konzept, Abschnitte „Informationsarchitektur“ (Home: Was ist heute wichtig?), „UX auf Mobile, Tablet und Desktop“ (eine, zwei oder drei Spalten), „Gamification & Progression“ (Wochenrhythmus statt Kette, Rasttag mit einem Tipp, Episodenzählung, keine Verlustdrohungen) und „Visuelles Designsystem“ (Episodentitel in Shippori Mincho B1); Prototyp `Main.html` und `DesktopHome.html`; E5, E17 (ADR 0020), E18 und E20 bis E23

## Kontext

Home zeigte bis hier nur die Stufen aus den Ereignissen, das Konto und „Abmelden“. Der Prototyp zeigt eine Tagesepisode: „第N話“, Datum, einen Episodentitel und eine Begrüßung, darunter Hauptquest, Nebenquests, Wochenrhythmus mit Rasttag, die Balance der Woche und die nächsten Termine. Auf dem Desktop stehen die Widgets in einem Raster, das sich anpassen lässt.

Den Wochenrhythmus samt Serie rechnet `@shinka/core` seit Schritt 1 (`summarizeWeeks`, `rhythmStreak`), doch einen Rasttag konnte man nirgends eintragen. Das Profil entsteht erst, wenn die App etwas darin speichert; wann das Konto angelegt wurde, kennt das Gerät nicht.

Teil 1 bringt Home für Smartphone, Tablet und Desktop mit allen Widgets des Prototyps außer den Systemhinweisen. Teil 2 bringt das anpassbare Raster auf dem Desktop.

## Entscheidung

### Tagesepisode

1. **Episode N.** Tag 1 ist der früheste Tag mit einem Eintrag: das erste Ereignis, die erste Quest oder das Profil. Zeitpunkte rechnet die App in der Zone des Profils in Tage um. Episode N ist die Zahl der Kalendertage seit Tag 1 plus eins; ohne Eintrag ist heute Episode 1. Weil alles aus abgeglichenen Daten kommt, zeigen alle Geräte dieselbe Zahl.
2. **Episodentitel.** Bis zu drei Stichwörter aus den Quests des Tages, Hauptquest zuerst, verbunden wie „Offline-Sync, Kniebeugen und Weimar“.
   - Das Stichwort einer Quest ist das erste Wort ihres Titels mit mindestens zwei Buchstaben, ohne Ziffern und kein Füllwort. Die Füllwörter sind die der Schnellerfassung, etwa „der“, „von“ und „heute“. Satzzeichen am Rand fallen weg, Bindestriche bleiben; ein Wort, das schon vorkommt, zählt nicht noch einmal.
   - Zu den Quests des Tages gehören auch die heute abgehakten, damit der Titel stehen bleibt, während der Tag läuft.
   - Ohne Quest heißt der Tag „Ein freier Tag“, mit Rasttag „Rasttag“.
   - Gesetzt in der Mincho-Schrift der App (`sigilFont`): im Browser Shippori Mincho B1, wenn sie installiert ist, sonst die Mincho des Systems. Die Einstellung der Intensität gibt es noch nicht; Home zeigt den Titel wie in der Standardstufe „Dezent“.
3. **Kopf.** „第N話“, das Datum wie „Donnerstag, 24. Dezember“, der Titel und eine Begrüßung nach der Stunde in der Zone des Profils: bis 5 Uhr „Gute Nacht“, bis 11 „Guten Morgen“, bis 18 „Guten Tag“, sonst „Guten Abend“. Ist im Profil ein Name eingetragen (`display_name`), steht er dahinter. Dann folgt die Zahl der offenen Quests des Tages, bis zwölf in Worten: „Drei Quests stehen heute an.“ Ohne offene Quest heißt es „Heute steht nichts an.“ oder, wenn heute schon etwas abgehakt ist, „Heute steht nichts mehr an.“

### Quests des Tages

4. **Was heute ansteht:** offene Quests, die heute fällig oder überfällig sind. Quests ohne Termin stehen nicht auf Home. Steht heute nichts an, nennt die leere Karte die Zahl der Quests ohne Termin und führt zu den Quests.
5. **Hauptquest** ist die erste nach Priorität (höchste zuerst), dann Termin (überfällige zuerst), Uhrzeit und Titel. Die Karte zeigt:
   - Bereich mit Marker und Priorität, rechts „fällig heute“ oder „überfällig seit gestern“;
   - den Titel;
   - für einmalige Quests die Stufe auf dem Board (Backlog, Aktiv, Review, Fertig), für wiederkehrende die Wiederholung;
   - den Fortschritt wie in der Liste, etwa „3 von 7 Schritten“ mit Balken, bei Sprache und Wissen die fertige Zeile der Lens;
   - das Kanji des Bereichs als Wasserzeichen.
6. **Nebenquests** sind die nächsten bis zu vier, je mit Siegel, Titel und der Zeile aus der Liste. Gibt es mehr, führt „N weitere Quests für heute“ zu den Quests.
7. **Öffnen** wie in der Liste: auf dem Smartphone als eigener Screen, auf Tablet und Desktop neben der Liste. Abhaken auf Home kommt mit Teil 2.
8. Weil sich die Details jetzt auch von Home öffnen, heißt ihr Knopf oben links „Zurück“ statt „Quests“. Er führt wie bisher dorthin, woher man kam.

### Wochenrhythmus und Rasttag

9. **Aktiver Tag** ist ein lokaler Tag mit mindestens einem Ereignis außer dem Rasttag: erledigte Quest, Schritt, Satz, bewertete oder wiedererkannte Karte, Erkenntnis oder Fokus-Session (`ACTIVITY_EVENT_TYPES` im Kern).
10. **Rasttag** ist das Ereignis `rhythm.rest_day_set`, Version 1, mit Tag und `rest` (eingetragen oder zurückgenommen).
    - Ohne fachlichen Schlüssel, weil Eintragen und Zurücknehmen sich abwechseln. Je Tag gilt die zuletzt eingetragene Änderung nach `occurred_at`, bei gleicher Zeit die mit der größeren ID. So kommen auch zwei Geräte ohne Netz zum selben Ergebnis.
    - Eintragen geht nur für heute, mit „Heute als Rasttag eintragen“; danach steht dort „Rasttag zurücknehmen“.
    - Ein Rasttag zählt wie ein aktiver Tag, ein Tag mit beidem einmal. XP gibt es keine, Erinnerungen löst er keine aus.
    - Das Schema gilt für Zod, Ajv und Java gleich; `DedupKeys` kennt den Typ mit leerer Vorlage. Eine neue Tabelle oder Migration braucht es nicht.
11. **Woche und Serie.**
    - Die Woche läuft von Montag bis Sonntag (ISO), Ziel sind fünf Tage (`DEFAULT_ACTIVE_DAYS_TARGET`). Eine Einstellung dafür kommt mit dem Profil.
    - Texte wie im Prototyp: „2 von 5 Tagen geschafft. Noch 3 Tage bis zum Wochenziel.“, „… Ein aktiver Tag oder ein Rasttag fehlt noch.“, „Wochenziel erreicht. Erholung zählt mit.“
    - Ein vergangener Tag ohne Eintrag sieht aus wie einer, der noch kommt: kein Kreuz, keine Warnung.
    - Die Serie zählt Wochen in Folge mit erreichtem Ziel; die laufende Woche unterbricht sie nicht (`rhythmStreak`). „Noch keine Serie“, „Serie: 1 Woche“, „Serie: 8 Wochen“.

### Balance, Termine und Stufen

12. **Balance der Woche:** XP je Bereich von Montag bis heute, als Balken im Verhältnis zum größten Wert, daneben „N XP“. Ohne XP in dieser Woche erklärt ein Satz, was hier zählt.
13. **Nächste Termine:** die nächsten drei offenen Quests mit Termin nach heute, nach Tag, Uhrzeit, Priorität und Titel. Links Wochentag und Tag, rechts Titel und etwa „Entwicklung, P1, in 3 Tagen“.
14. **Stufen** bleiben auf Home, bis es Progress gibt, mit denselben Kennungen wie bisher. Konto und „Abmelden“ stehen unten.

### Raster

15. **Spalten nach der Breite neben der Navigation:** ab 940 Punkten drei, ab 680 zwei, sonst eine.
    - Damit hat ein Desktop ab etwa 1.200 Punkten Fensterbreite samt Seitenleiste drei Spalten, wie die Umbrüche im Konzept, und ein Tablet ab 768 Punkten zwei.
    - Schmaler würde der Wochenrhythmus in drei Spalten nicht passen.
16. **Reihenfolge.**
    - Eine Spalte wie im Prototyp: Hauptquest, Nebenquests, Wochenrhythmus, Balance, Termine, dann die Stufen.
    - Zwei Spalten: links Hauptquest, Nebenquests und Termine, rechts Rhythmus, Balance und Stufen.
    - Drei Spalten: Hauptquest und Nebenquests, Rhythmus und Balance, Termine und Stufen.
    - Ein Widget ohne Inhalt fällt samt Abstand weg.
    - Auf dem Smartphone öffnet ein Plus die Schnellerfassung wie in den Quests; auf Tablet und Desktop legt die Seitenleiste Quests an.
    - Seit Teil 2 (ADR 0028, Punkt 3) stehen die Widgets auf Tablet und Desktop in Zeilen eines Rasters mit Größen, die sich anpassen lassen, statt in diesen festen Spalten.

### Gemeinsamer Code

17. **Eine Zählung für beide Tabs.**
    - Die Quests und ihre Zählung (Schritte, Sätze, Karten, Teilfragen) liest jetzt ein `QuestDataProvider` um die Tabs, einmal für Quests und Home. Vorher las sie der Quest-Screen selbst; das Verhalten dort bleibt gleich.
    - Liefen dieselben Abfragen für jeden Tab einzeln, käme die Zahl der Sätze in der Liste nach dem Erfassen etwa eine Viertelsekunde nach der Zeile. Das hat der bestehende Browser-Test der Quest-Liste gezeigt.
    - Home rechnet auch im Hintergrund weiter, damit es beim Wechsel sofort den aktuellen Stand zeigt.
    - Die Schnellerfassung gibt `isStopword` frei, `useProfile` liefert zusätzlich Namen und Anlagezeit, und das Lesen der Ereignisse für Home zieht nach `src/home/events.ts`.

### Prüfung

18. **Tests.**
    - Vitest prüft im Kern den Rasttag: die letzte Änderung gilt, Gleichstand nach ID, Ereignis ohne Schlüssel, keine XP und dass er nicht als Aktivität zählt. In `contracts` prüft es das neue Schema mit Fixtures. In der App prüft es Episode, Titel, Begrüßung, Reihenfolge des Tages, Wochenrhythmus samt Serie, Balance, Termine, Spalten und das Schreiben des Rasttags.
    - JUnit: `DedupKeysTest` mit dem Rasttag ohne Schlüssel. Die Parität der Schemas mit dem Java-Validator prüft die CI.
    - Der Browser-Test `e2e/home.mjs` prüft mit einem Smartphone und einem Desktop gegen die echten Dienste:
      - die erste Episode, eine Spalte auf dem Smartphone und drei auf dem Desktop;
      - Quests aus dem Plus auf Home als Hauptquest, Nebenquest und Termine samt Titel;
      - das Öffnen auf beiden Geräten;
      - Abhaken mit aktivem Tag, Balance und stehendem Titel;
      - Rasttag eintragen, zurücknehmen und ohne Netz eintragen, auf beiden Geräten und beim Server;
      - Fortschritt der Vorwoche für Episode und Serie.
    - Der Emulator-Ablauf trägt auf Home einen Rasttag ein, `e2e/android/run.sh` prüft das Ereignis in PostgreSQL.
    - Geänderte bestehende Tests: `packages/core/test/xp.test.ts` zählt den Rasttag mit, ohne dass sich die erwarteten XP ändern. Der Android-Ablauf scrollt zu den Stufen, die jetzt weiter unten stehen. Keiner prüft weniger als vorher.

## Nicht in diesem Teil

- Das Raster auf dem Desktop mit drei Größen je Widget, Verschieben, Ausblenden und Anheften sowie die Tastenkürzel J/K, X und F auf Home (Teil 2).
- Abhaken direkt auf Home (Teil 2).
- Systemhinweise, die das Verhalten auswerten, und eine Reihenfolge der Widgets, die sich selbst anpasst.
- Die Einstellungen für Intensität, Wochenziel und Namen; sie kommen mit dem Profil.
- Shippori Mincho B1 als mitgelieferte Schrift, „noch N XP“ an der Hauptquest, Rasttage für andere Tage als heute.

## Folgen

- Ein Rasttag gilt auf allen Geräten. Tragen zwei Geräte ohne Netz verschieden ein, gilt nach dem Abgleich die spätere Änderung.
- Kommt ein Ereignis für einen früheren Tag später an, etwa von einem Gerät, das lange ohne Netz war, kann sich die Episodennummer erhöhen und die Serie ändern.
- Quests ohne Termin erscheinen nie als Haupt- oder Nebenquest.
- Ältere App-Versionen kennen den Rasttag nicht und lassen ihn beim Zählen der XP und der Stufen aus.

## Im Code und geprüft durch

- `packages/core/src/events.ts`, `xp.ts` und `rhythm.ts`, geprüft durch `packages/core/test/events.test.ts`, `xp.test.ts` und `rhythm.test.ts`; `packages/lenses/src/shared/events.ts` und `contracts/schemas/event.rhythm.rest_day_set.v1.schema.json` mit Fixtures.
- Server: `DedupKeys` in `shinka-domain`, geprüft durch `DedupKeysTest`.
- App: `apps/app/app/(tabs)/index.tsx`, `apps/app/src/home/` mit `episode.ts`, `week.ts`, `layout.ts`, `events.ts`, `rest-day.ts` und `widgets.tsx`, dazu `apps/app/src/quests/items.tsx` mit dem Provider in `apps/app/app/(tabs)/_layout.tsx`; geprüft durch `apps/app/test/home.test.ts`, `e2e/home.mjs`, `e2e/quests.mjs` und `e2e/android/quest-erfassen-und-abhaken.yaml`.
