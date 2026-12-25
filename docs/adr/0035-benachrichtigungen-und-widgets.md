# 0035 Schritt 8, Teil 7: Benachrichtigungen, Widget und Timer auf dem Sperrbildschirm

- Status: festgelegt am 25. Dezember 2026 für Roadmap-Schritt 8, Teil 7, umgesetzt in den Pull Requests #19 (Benachrichtigungen) und #20 (Widget und Timer). Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfragen jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten damit als E32. Keine Entscheidung hier ändert eine freigegebene: Die Architektur nennt `expo-widgets` für Widgets und Sperrbildschirm, ADR 0012 bleibt die Regel für Daten auf dem Gerät.
- Grundlage: Konzept, Abschnitte „UX auf Mobile, Tablet und Desktop“ (Push, Homescreen-Widget, Timer auf dem Sperrbildschirm; im Browser Benachrichtigungen), „Gamification & Progression“ (keine Benachrichtigungen, die mit Verlust drohen) und „Architektur“ (`expo-widgets`); Prototyp `Profile.dc.html` (Benachrichtigungen); ADR 0012, ADR 0022 (Pausentimer), ADR 0023 (Fokus-Session)

## Kontext

Der Prototyp zeigt im Profil fünf Schalter: Erinnerungen an Quests zum geplanten Zeitpunkt und nie in der Ruhezeit, Timer auf dem Sperrbildschirm, Sync-Hinweise nur bei Konflikten, das Wochenreview am Sonntag um 18 Uhr und „Warnungen vor Verlust“, die es bewusst nicht gibt.

Push vom Server braucht Zugänge bei Apple und Google, die es noch nicht gibt; iOS baut weder diese Umgebung noch die CI. `expo-widgets` baut seit SDK 58 auch Widgets für Android und Benachrichtigungen mit eigenem Layout; Live Activities und Zeitleisten gibt es nur auf iOS.

## Entscheidung

### Umfang

1. **Teil 7 kommt in zwei Pull Requests:** zuerst die Benachrichtigungen, dann das Widget „Heute“ für Android und der Timer auf dem Sperrbildschirm für Android. Widgets und Live Activities für iOS folgen, sobald es ein Konto bei Apple gibt und iOS gebaut wird; bis dahin wäre ihr Code ungeprüft.

### Benachrichtigungen (Pull Request #19)

2. **Nur lokal geplant**, mit `expo-notifications`, auf iOS und Android; kein Push vom Server. Im Browser gibt es keine Benachrichtigungen; das Profil sagt das.
3. **Erinnerungen an Quests:** für jede offene Quest mit Uhrzeit zu ihrem Zeitpunkt, höchstens für die nächsten 14 Tage und höchstens 50. Text: Titel der Quest und „Jetzt fällig“. Fällt ein Zeitpunkt in die Ruhezeit von 22 bis 7 Uhr, kommt die Erinnerung um 7 Uhr mit „War um 23:30 fällig“.
4. **Wochenreview:** jeden Sonntag um 18 Uhr: „Deine Woche“ mit „Schau in Progress, wie sie lief.“ Ohne Zahlen und ohne Druck, also nichts, was mit Verlust droht.
5. **Schalter im Profil** unter „Benachrichtigungen“, je Gerät, nicht synchronisiert: Erinnerungen an Quests und Wochenreview, beide an. Die Ruhezeit steht als Text dabei. „Warnungen vor Verlust“ steht ausgegraut mit „gibt es in SHINKA bewusst nicht“. Sync-Hinweise entfallen: Konflikte löst die App feldweise selbst (ADR 0011), abgelehnte Änderungen zeigt sie schon an.
6. **Planen:** Die App plant alles neu, wenn sich Quests oder Schalter ändern und beim Start; sie fragt nach der Erlaubnis, sobald etwas zu planen ist. Ohne Erlaubnis sagt das Profil, dass Benachrichtigungen aus sind, und wie man sie erlaubt.
7. **Schutz nach ADR 0012:** Beim Abmelden löscht die App alle geplanten und angezeigten Benachrichtigungen; die Schalter gehören zu den lokalen Daten und verschwinden mit. Auf Android steht der Inhalt auf einem gesperrten Bildschirm nicht im Klartext (Sichtbarkeit „privat“).

### Widget und Timer (Pull Request #20)

8. **Widget „Heute“ für Android** mit `expo-widgets`: Fortschritt des Tages und die Hauptquest wie auf Home; die App schreibt den Stand, wenn er sich ändert. Antippen öffnet die App.
9. **Timer auf dem Sperrbildschirm für Android:** eine laufende Fokus-Session und die Pause zwischen Sätzen als dauerhafte Benachrichtigung mit Restzeit, als eigener Schalter im Profil, an.

### Tests

10. Vitest für Planen, Ruhezeit, Grenzen und Texte; ein Browser-Test, dass der Browser statt der Schalter einen Hinweis zeigt; im Android-Ablauf eine Quest für morgen um 9 Uhr, deren Erinnerung das Profil nennt, wie das System sie hält, und `run.sh` im System findet, und nach dem Abmelden keine geplante Benachrichtigung mehr. Für Pull Request #20 entsprechend Widget und Timer.

## Folgen

- Erinnerungen kommen nur auf Geräten, auf denen die App installiert ist und die Schalter an sind.
- Push vom Server, iOS-Widgets und Live Activities bleiben offen, bis es die Konten bei Apple und Google gibt.
