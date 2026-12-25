# 0042 Schritt 11: Barrierefreiheit im Browser nach WCAG 2.2 AA

- Status: festgelegt am 25. Dezember 2026, umgesetzt in Pull Request #27. Entschieden nach Hasans Anweisung vom 24. Dezember 2026, ohne Rückfrage jeweils die empfohlene Möglichkeit zu nehmen; die Punkte gelten als E39. Keine Entscheidung hier ändert eine freigegebene.
- Grundlage: Konzept, Abschnitt „Qualität“ („Text erreicht mindestens ein Kontrastverhältnis von 4,5:1 nach WCAG AA. Dynamische Schriftgrößen, Screenreader-Labels und die Einstellung für reduzierte Bewegung werden in jeder Lens geprüft.“) und Abschnitt „Visuelles Design“ („Alle fünf Bereichsfarben sind in beiden Themes auf Kontrast … geprüft. Im hellen Theme Asa sind sie dunkler gesetzt.“; „Bewegung“); ADR 0030 (Welten), ADR 0032 (Wissenskarte)

## Kontext

Nach Schritt 10 ist alles gebaut, was das Konzept beschreibt und ohne Hasans Konten oder offene Fragen geht. Die Qualitätsziele sind erst zum Teil geprüft: Ein Vitest-Test rechnet den Kontrast von Text und Grund nach, Screenreader-Namen und Rollen prüft bisher nichts. Eine erste Prüfung mit axe-core im Browser fand auf fast jedem Screen Verstöße:

- Knöpfe mit eigenem Namen, der vom sichtbaren Text abweicht (WCAG 2.5.3, „Label in Name“), etwa „Hauptquest öffnen: …“, die Welten im Profil, die Karten des Boards, die Erfolge in Progress.
- Rollen ohne passende Umgebung: Reiter der Seitenleiste ohne Liste der Reiter, Spalten des Boards als Liste mit anderen Kindern, `aria-selected` an Knöpfen der Befehlspalette, ein Name an einem Element ohne Rolle.
- Kontrast: Texte offener Erfolge und abgeschlossener Kampagnen, über die Deckkraft abgeschwächt, und in Asa die Bereichsfarben als Text, zum Beispiel Fitness mit 4,28:1 auf Weiß.
- Sterne der Wissenskarte, deren tippbare Flächen sich überlappen (WCAG 2.5.8), und Explore ohne fokussierbaren Inhalt per Tastatur nicht erreichbar.

## Entscheidung

### Prüfung

1. **Browser-Test mit axe-core 4.14.1** (`e2e/accessibility.mjs`): axe prüft jeden Screen nach den Regeln für WCAG 2.0, 2.1 und 2.2, jeweils Stufe A und AA, auf einem Smartphone und einem Desktop, in Yoru, Asa und Sumi. Jede Verletzung lässt den Test scheitern, die Meldung nennt Screen, Regel und Element. axe-core steht unter der MPL-2.0 und läuft nur im Test, nicht in der App.
   - Abgedeckt: Anmeldung, ein neues Konto mit Karte „Willkommen“ und leeren Screens, die fünf Schritte des Kaltstarts, das Formular einer Sprache; mit Daten Home, Quests, Schnellerfassung und Befehlspalette mit erkanntem Satz, Details, Board, Kampagne, Mission, „Neue Kampagne“, die vier Lenses mit ihren Reitern und der umgedrehten Karteikarte, Progress, Explore und Profil.
   - Eine Selbstprobe zu Beginn verlangt, dass axe zwei eingebaute Verstöße meldet; sonst prüft der Test nichts.

### Namen

2. **Der Name eines Knopfs kommt aus seinem sichtbaren Text.** Ein eigener Name bleibt nur für Knöpfe ohne Text, etwa Symbole, oder er beginnt mit dem sichtbaren Text, wie „Esc, Befehlspalette schließen“. Zeichen ohne Bedeutung für den Namen, wie die Siegel der Bereiche, die Kanji der Welten und der Balken in einer Karte, sind für Screenreader ausgeblendet.

### Rollen

3. **Rollen stehen in ihrer Umgebung:** Die Reiter der Seitenleiste liegen in einer Liste der Reiter. Eine Spalte des Boards ist eine Gruppe mit Namen, ihre Karten stehen darin in einer Liste aus Einträgen. Die Befehlspalette markiert den gewählten Eintrag mit `aria-current` statt `aria-selected`. Die Fläche hinter der Palette schließt sie nur per Maus und ist für Screenreader und Tastatur unsichtbar.

### Kontrast

4. **Texte werden nie über die Deckkraft abgeschwächt.** Bei offenen Erfolgen und abgeschlossenen Kampagnen werden nur Zeichen und Balken blasser. Text auf einer mit der Bereichsfarbe getönten Fläche steht in Tinte.
5. **Die Bereichsfarben von Asa sind dunkler gesetzt,** so dass sie als Text auf Grund und Flächen mindestens 4,5:1 erreichen, auch auf der dunkelsten Fläche: Entwicklung #097282 (vorher #0B8FA3), Fitness #B83D1A (#D9481F), Sprachen #7150D3 (#7B5CD6), Wissen #88600B (#B5800E), Rituale #14755C (#17866A). Yoru und Sumi bleiben, wie sie sind; die Werte von Yoru im Konzept gelten weiter. Ein Vitest-Test prüft für jede Welt jede Bereichsfarbe als Text auf Grund und Fläche und als Fläche hinter Knopftext.

### Bedienung

6. **Sterne der Wissenskarte:** Die tippbare Fläche ist höchstens 44 Pixel groß, aber so klein, dass sich keine zwei Flächen überlappen: Seitenlänge ist der Abstand zum nächsten Stern geteilt durch √2. Bisher konnte ein Stern die Mitte eines anderen verdecken.
7. **Explore ist im Browser per Tastatur erreichbar,** auch wenn darin noch nichts fokussierbar ist.

### Bewegung und Schrift

8. **Bewegung:** Die App zeigt außer dem Ziehen im Board keine Animationen, also gibt es nichts zu reduzieren. Übergänge zwischen Screens auf iOS und Android folgen dem System. Kommt eine Animation dazu, richtet sie sich nach „Bewegung reduzieren“.
9. **Schriftgrößen und Screenreader auf iOS und Android** prüft ein späterer Teil im Emulator; dieser Teil prüft den Browser.

## Folgen

- Neue Screens und Änderungen prüft der Browser-Test in der CI mit; ein Verstoß nennt Screen, Regel und Element.
- In Asa wirken die Bereichsfarben etwas tiefer. Das Konzept sagt schon, dass sie dort dunkler gesetzt sind.
- Bei sehr vielen Themen nah beieinander werden die Flächen der Sterne kleiner als 24 Pixel; dann gilt WCAG 2.5.8 nur über den Abstand, der bei sehr dichten Karten fehlen kann. Ein Weg über eine Liste der Themen wäre eine eigene Entscheidung.
- axe-core findet nicht alles: Reihenfolge beim Vorlesen, verständliche Texte und die Bedienung mit Screenreader prüft es nicht.
