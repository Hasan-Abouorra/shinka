#!/usr/bin/env bash
# Android-Test im Emulator (ADR 0019): Die App meldet sich an, prüft ihre Verschlüsselung, legt eine
# Quest an und lädt sie hoch. Von außen prüft das Skript, dass die Datei auf dem Gerät nicht als
# SQLite lesbar ist und die Quest beim Server ankommt. Danach erfasst die App eine Quest über die
# Schnellerfassung und hakt sie ab (ADR 0020); Quest und XP-Ereignis müssen beim Server ankommen.
# Auf dem Board setzt sie eine Quest in den Details auf Aktiv; der Server muss den Status aus V2 haben.
# Fitness-, Dev-, Sprach- und Wissens-Lens müssen ihre Zeilen und Ereignisse ebenfalls beim Server abliefern,
# Home den Rasttag (ADR 0027) und eine dort abgehakte Quest (ADR 0028).
# Ein zweites Gerät lädt über die API eine Quest hoch, die auf dem Android-Gerät erscheint. Nach dem Abmelden liegt keine Datenbankdatei und kein
# Wert der App mehr auf dem Gerät. Zum Schluss meldet sich die App mit der größten Schrift wieder an; die wichtigsten
# Screens und alle Lenses müssen öffnen, und jedes anklickbare Element braucht einen Namen für TalkBack (ADR 0043).
# Erwartet APK, LOGS und das Maestro-Programm im PATH.
set -Eeuo pipefail
ACCOUNT="android-$(date +%s)"
DATA=/data/data/app.shinka
mkdir -p "$LOGS"
report() { echo "::notice title=Android im Emulator::$1"; }

# Scheitert ein Befehl, hält das Skript fest, was die App gerade zeigt und meldet. Die CI zeigt
# android-fehler.txt als Hinweis, weil ihre Protokolle nicht überall lesbar sind.
diagnose() {
  {
    echo "--- Logcat: JavaScript, React Native und Abstürze"
    # Ohne die Meldungen von PowerSync, dass ein Abgleich auf den Upload wartet; sie füllen sonst alles.
    timeout 20 adb logcat -d -v brief ReactNativeJS:V ReactNative:W AndroidRuntime:E '*:S' 2>&1 | grep -v 'Could not apply checkpoint' | tail -30
    echo "--- System: hängende App, Fokus des Fensters"
    timeout 20 adb logcat -d -v brief ActivityManager:W '*:S' 2>&1 | grep -iE 'anr|not responding|crash|died|app.shinka' | tail -10
    timeout 20 adb shell dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -2
    echo "--- Text auf dem Bildschirm"
    local shown=""
    if timeout 20 adb shell uiautomator dump /sdcard/bildschirm.xml > /dev/null 2>&1 &&
      timeout 20 adb pull /sdcard/bildschirm.xml "$LOGS/bildschirm.xml" > /dev/null 2>&1; then
      shown=$(grep -o '\(text\|content-desc\|resource-id\)="[^"]\+"' "$LOGS/bildschirm.xml" | head -60 || true)
    fi
    if [ -n "$shown" ]; then
      echo "$shown"
    else
      # uiautomator gibt nichts, solange sich etwas bewegt; Maestro liest die Elemente trotzdem.
      echo "(uiautomator ohne Ergebnis, Elemente laut Maestro)"
      timeout 90 maestro hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|resource-id)" : "[^"]+"' | head -60 || true
    fi
    echo "--- Maestro"
    grep -ho '<failure[^<]*' "$LOGS"/maestro-*.xml 2> /dev/null | head -3 || true
  } > "$LOGS/android-fehler.txt" 2>&1
}
on_error() {
  local status=$?
  echo "::error title=Android-Test::Gescheitert in Zeile $1: $2"
  diagnose
  exit "$status"
}
trap 'on_error "$LINENO" "$BASH_COMMAND"' ERR
# Maestro läuft mit Java 17 aus dem Runner; Java 25 ist für die API da.
maestro() { JAVA_HOME="${JAVA_HOME_17_X64:-${JAVA_HOME:-}}" command maestro "$@"; }

adb install -r "$APK"
adb root >/dev/null && sleep 3
adb wait-for-device

maestro test -e ACCOUNT="$ACCOUNT" --format junit --output "$LOGS/maestro-1.xml" e2e/android/anmelden-und-anlegen.yaml

database=$(adb shell "ls $DATA/databases/shinka/" | tr -d '\r' | grep '\.sqlite$' | head -1)
head=$(adb shell "head -c 16 $DATA/databases/shinka/$database" | tr -d '\0\r')
if [ -z "$database" ] || [ "$head" = "SQLite format 3" ]; then
  echo "::error::Datenbank auf dem Gerät fehlt oder ist unverschlüsselt ($database)"
  exit 1
fi
report "Datenbankdatei $database beginnt nicht mit dem SQLite-Kopf"

arrived=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM quests WHERE title = 'Quest von Android'")
if [ "$arrived" != "1" ]; then
  echo "::error::Die Quest vom Android-Gerät ist nicht beim Server angekommen ($arrived)"
  exit 1
fi
report "Quest vom Android-Gerät liegt in PostgreSQL"

maestro test --format junit --output "$LOGS/maestro-quests.xml" e2e/android/quest-erfassen-und-abhaken.yaml
# Der zweite Teil macht in der Quest-Liste weiter. Zwei Aufrufe statt einem, weil Maestro seinen Treiber nach gut
# zehn Minuten in einem Ablauf verlor (Bestandsaufnahme, Abschnitt 41).
maestro test --format junit --output "$LOGS/maestro-quests-2.xml" e2e/android/sprache-wissen-kampagnen.yaml
# Abhaken schreibt ein Ereignis und erledigt die Quest; beides lädt die App im Hintergrund hoch.
completed=0
for _ in $(seq 1 30); do
  completed=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM events e JOIN quests q ON q.id::text = e.payload->>'questId' WHERE q.title = 'Kniebeugen' AND q.status = 'done' AND e.type = 'quest.completed' AND e.payload->>'stat' = 'FIT'")
  [ "$completed" = "1" ] && break
  sleep 2
done
if [ "$completed" != "1" ]; then
  echo "::error::Erledigte Quest oder XP-Ereignis vom Android-Gerät fehlen beim Server ($completed)"
  exit 1
fi
report "Schnellerfassung und Abhaken auf Android: Quest erledigt, XP-Ereignis liegt in PostgreSQL"
active=""
for _ in $(seq 1 30); do
  active=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT status FROM quests WHERE title = 'Quest von Android'")
  [ "$active" = "active" ] && break
  sleep 2
done
if [ "$active" != "active" ]; then
  echo "::error::Status Aktiv vom Board auf Android fehlt beim Server ($active)"
  exit 1
fi
report "Board auf Android: Status Aktiv aus den Details liegt in PostgreSQL"
# Fitness-Lens (ADR 0022): zwei Sätze mit 42,5 kg als eigene Zeilen der Version 2, jeder mit seinem
# Ereignis, das die ID der Zeile trägt.
logged=0
for _ in $(seq 1 30); do
  logged=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM quest_items i JOIN quests q ON q.id = i.quest_id JOIN events e ON e.type = 'fitness.set_logged' AND e.payload->>'itemId' = i.id::text WHERE q.title = 'Rudern' AND i.kind = 'set' AND i.payload_version = 2 AND (i.payload->>'weightKg')::numeric = 42.5 AND (i.payload->>'reps')::int = 10 AND i.payload->>'occurrence' = 'once'")
  [ "$logged" = "2" ] && break
  sleep 2
done
if [ "$logged" != "2" ]; then
  echo "::error::Sätze oder Ereignisse aus der Fitness-Lens auf Android fehlen beim Server ($logged von 2)"
  exit 1
fi
report "Fitness-Lens auf Android: zwei Sätze mit 42,5 kg und ihre Ereignisse liegen in PostgreSQL"
# Am Ende der Pause vibriert das Telefon; ohne diese Berechtigung ginge das unter Android nicht. Die
# Ausgabe erst ganz lesen: grep -q in der Pipe beendete adb vorzeitig, und pipefail meldete das als Fehler.
package_info=$(adb shell dumpsys package app.shinka | tr -d '\r')
if ! grep -q "android.permission.VIBRATE: granted=true" <<< "$package_info"; then
  echo "::error::Die App hat die Berechtigung android.permission.VIBRATE nicht"
  exit 1
fi
report "Android-App darf vibrieren; die kurze Pause lief in der Fitness-Lens bis zum Ende"
# Dev-Lens (ADR 0023): der abgehakte Schritt mit seinem Ereignis samt Dedup-Schlüssel, der Bug mit P1
# und der Branch aus der Schnellerfassung. Die Fokus-Session unter einer Minute hält nichts fest.
dev=""
for _ in $(seq 1 30); do
  dev=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT (SELECT count(*) FROM quest_items i JOIN quests q ON q.id = i.quest_id JOIN events e ON e.type = 'dev.step_completed' AND e.dedup_key = 'dev.step_completed:' || i.id::text AND e.payload->>'questId' = q.id::text WHERE q.title = 'feature/android-login mergen' AND q.lens = 'dev' AND q.payload->>'branch' = 'feature/android-login' AND i.kind = 'step' AND i.done) || ' ' || (SELECT count(*) FROM quest_items i JOIN quests q ON q.id = i.quest_id WHERE q.title = 'feature/android-login mergen' AND i.kind = 'bug' AND i.payload->>'severity' = 'P1' AND NOT i.done) || ' ' || (SELECT count(*) FROM events WHERE type = 'focus.session_completed')")
  [ "$dev" = "1 1 0" ] && break
  sleep 2
done
if [ "$dev" != "1 1 0" ]; then
  echo "::error::Schritt, Ereignis oder Bug aus der Dev-Lens auf Android fehlen beim Server, oder eine Fokus-Session unter einer Minute wurde festgehalten (Schritte, Bugs, Fokus: $dev)"
  exit 1
fi
report "Dev-Lens auf Android: abgehakter Schritt mit Ereignis und Bug mit P1 liegen in PostgreSQL; die kurze Fokus-Session hielt nichts fest"
# Sprach-Lens (ADR 0024): Spanisch mit zwei neuen Karten am Tag und der täglichen Quest, die auf die
# Sprache verweist, samt Vorlage; ein Eintrag mit seinen zwei Karten; eine Bewertung „Gut“ mit Ereignis.
# ADR 0026: dazu „Nochmal“ aus der Übungsform Hören, mit Methode „listening“ in Protokoll und Ereignis.
language=""
for _ in $(seq 1 30); do
  language=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT (SELECT count(*) FROM languages l JOIN quests q ON q.id = l.daily_quest_id WHERE l.name = 'Spanisch' AND l.code = 'es' AND l.new_cards_per_day = 2 AND q.lens = 'language' AND q.recurrence_rule = 'FREQ=DAILY' AND q.payload->>'languageId' = l.id::text AND EXISTS (SELECT 1 FROM vocab_templates t WHERE t.language_id = l.id)) || ' ' || (SELECT count(*) FROM cards c JOIN vocab_entries e ON e.id = c.entry_id WHERE e.payload->'fields' @> '[{\"key\":\"word\",\"value\":\"beber\"}]') || ' ' || (SELECT count(*) FROM review_logs r JOIN events ev ON ev.type = 'language.card_reviewed' AND ev.payload->>'cardId' = r.card_id::text AND ev.payload->>'rating' = r.rating::text WHERE r.rating = 3 AND r.method = 'flashcard') || ' ' || (SELECT count(*) FROM review_logs r JOIN events ev ON ev.type = 'language.card_reviewed' AND ev.payload->>'cardId' = r.card_id::text AND ev.payload->>'rating' = r.rating::text AND ev.payload->>'method' = r.method WHERE r.rating = 1 AND r.method = 'listening')")
  [ "$language" = "1 2 1 1" ] && break
  sleep 2
done
if [ "$language" != "1 2 1 1" ]; then
  echo "::error::Sprache, tägliche Quest, Karten oder Bewertungen aus der Sprach-Lens auf Android fehlen beim Server (Sprachen, Karten, Bewertungen per Karteikarte und per Hören: $language)"
  exit 1
fi
report "Sprach-Lens auf Android: Spanisch mit täglicher Quest, zwei Karten und Bewertungen per Karteikarte und per Hören samt Ereignis liegen in PostgreSQL"
# Wissens-Lens (ADR 0025): die Quelle aus der Schnellerfassung, zehn Seiten weiter; eine Teilfrage; eine
# Erkenntnis aus dieser Quelle mit Tag, verknüpft mit der Teilfrage, und ihr Ereignis mit 15 KNW.
knowledge=""
for _ in $(seq 1 30); do
  knowledge=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT (SELECT count(*) FROM quest_items i JOIN quests q ON q.id = i.quest_id WHERE q.title = 'Buch Clean Code lesen 300 Seiten' AND q.lens = 'knowledge' AND i.kind = 'source' AND i.payload_version = 2 AND i.payload->>'title' = 'Clean Code' AND (i.payload->>'pagesTotal')::int = 300 AND (i.payload->>'pagesRead')::int = 10) || ' ' || (SELECT count(*) FROM notes n JOIN quest_items s ON s.id = n.source_item_id JOIN note_links l ON l.note_id = n.id JOIN quest_items t ON t.id = l.target_item_id JOIN events e ON e.type = 'knowledge.insight_captured' AND e.dedup_key = 'knowledge.insight_captured:' || n.id::text WHERE n.tags = '[\"Namen\"]'::jsonb AND s.kind = 'source' AND t.kind = 'subquestion' AND t.payload->>'text' = 'Was macht Code lesbar?')")
  [ "$knowledge" = "1 1" ] && break
  sleep 2
done
if [ "$knowledge" != "1 1" ]; then
  echo "::error::Quelle, Erkenntnis, Verknüpfung oder Ereignis aus der Wissens-Lens auf Android fehlen beim Server (Quellen, Erkenntnisse: $knowledge)"
  exit 1
fi
report "Wissens-Lens auf Android: Quelle mit zehn gelesenen Seiten und eine Erkenntnis mit Tag, Verknüpfung zur Teilfrage und Ereignis liegen in PostgreSQL"
# Kampagnen (ADR 0037): „Halbmarathon laufen“ für Fitness mit der Mission „Grundlagenausdauer“ und darin die
# Quest aus der Mission heraus.
campaign=""
for _ in $(seq 1 30); do
  campaign=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM quests q JOIN missions m ON m.id = q.mission_id JOIN campaigns c ON c.id = m.campaign_id WHERE c.title = 'Halbmarathon laufen' AND c.stat = 'FIT' AND m.title = 'Grundlagenausdauer' AND m.status = 'active' AND q.title LIKE 'Lauf 5 km%'")
  [ "$campaign" = "1" ] && break
  sleep 2
done
if [ "$campaign" != "1" ]; then
  echo "::error::Kampagne, Mission oder die Quest darin fehlen beim Server (gefunden: $campaign)"
  exit 1
fi
report "Kampagnen auf Android: „Halbmarathon laufen“ mit der Mission „Grundlagenausdauer“ und der Quest daraus liegen in PostgreSQL"
# Ziele der Kampagnen (ADR 0038): „Rudern 60 kg“ mit dem Ziel 60 kg Rudern ab 40 kg; die Fitness-Lens zeigte den
# Abschnitt dieser Kampagne mit der Bestleistung aus den Sätzen.
goal=""
for _ in $(seq 1 30); do
  goal=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM campaigns WHERE title = 'Rudern 60 kg' AND stat = 'FIT' AND status = 'active' AND goal = '{\"v\": 1, \"kind\": \"weight\", \"exercise\": \"Rudern\", \"start\": 40, \"target\": 60}'::jsonb")
  [ "$goal" = "1" ] && break
  sleep 2
done
if [ "$goal" != "1" ]; then
  echo "::error::Die Kampagne „Rudern 60 kg“ mit ihrem Ziel fehlt beim Server (gefunden: $goal)"
  exit 1
fi
report "Kampagnenziel auf Android: „Rudern 60 kg“ mit dem Ziel 60 kg Rudern ab 40 kg liegt in PostgreSQL; die Fitness-Lens zeigte dazu „Bestleistung 42,5 kg“"
# Home (ADR 0027): der Rasttag von heute als Ereignis ohne fachlichen Schlüssel, für den Tag des Ereignisses.
# ADR 0028: dazu die Quest, die auf Home abgehakt wurde, erledigt und mit ihrem Ereignis.
home=""
for _ in $(seq 1 30); do
  home=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT (SELECT count(*) FROM events WHERE type = 'rhythm.rest_day_set' AND dedup_key IS NULL AND payload->>'v' = '1' AND payload->>'day' = local_day::text AND payload->'rest' = 'true'::jsonb) || ' ' || (SELECT count(*) FROM quests q JOIN events e ON e.type = 'quest.completed' AND e.payload->>'questId' = q.id::text AND e.dedup_key = 'quest.completed:' || q.id::text || ':once' WHERE q.title = 'Zimmer aufraeumen' AND q.status = 'done')")
  [ "$home" = "1 1" ] && break
  sleep 2
done
if [ "$home" != "1 1" ]; then
  echo "::error::Rasttag oder auf Home abgehakte Quest vom Android-Gerät fehlen beim Server (Rasttage, Quests: $home)"
  exit 1
fi
report "Home auf Android: der Rasttag von heute als Ereignis ohne Schlüssel und die auf Home abgehakte Quest mit Ereignis liegen in PostgreSQL"

# Konto und Daten (ADR 0031): Das Gerät hat seine Zeile in `devices` mit der Plattform angelegt.
platforms=""
for _ in $(seq 1 30); do
  platforms=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM devices WHERE platform = 'android'")
  [ "$platforms" = "1" ] && break
  sleep 2
done
if [ "$platforms" != "1" ]; then
  echo "::error::Die Zeile des Android-Geräts in devices fehlt beim Server (Zeilen mit android: $platforms)"
  exit 1
fi
report "Konto und Daten auf Android: Das Gerät steht mit seiner Plattform in devices beim Server"

# Anpassungen (ADR 0033): Die Einstellung aus dem Profil steht in ihrer eigenen Spalte beim Server.
mode=""
for _ in $(seq 1 30); do
  mode=$(docker exec postgres psql -U shinka -d shinka -tAc "SELECT count(*) FROM profiles WHERE adaptation_mode = 'hint'")
  [ "$mode" = "1" ] && break
  sleep 2
done
if [ "$mode" != "1" ]; then
  echo "::error::Die Stufe hint für Anpassungen fehlt beim Server (Profile mit adaptation_mode = 'hint': $mode)"
  exit 1
fi
report "Anpassungen auf Android: Die Stufe hint (Automatisch mit Hinweis) steht in profiles.adaptation_mode beim Server"

before=$(adb shell "cat $DATA/shared_prefs/*.xml 2>/dev/null" | tr -d '\r' | grep -c 'shinka\.' || true)
if [ "$before" = "0" ]; then
  echo "::error::Die App hat keine Werte im Keystore abgelegt; die Prüfung nach dem Abmelden wäre wertlos"
  exit 1
fi

# Benachrichtigungen (ADR 0035, Punkt 7): expo-notifications hält geplante Erinnerungen in den SharedPreferences,
# je Kennung ein Schlüssel. Vor dem Abmelden muss die Erinnerung da sein, sonst wäre die Prüfung danach wertlos.
planned=$(adb shell "cat $DATA/shared_prefs/*.xml 2>/dev/null" | tr -d '\r' | grep -c 'notification_request-quest:' || true)
if [ "$planned" = "0" ]; then
  echo "::error::Die App hat keine Erinnerung geplant; die Prüfung nach dem Abmelden wäre wertlos"
  exit 1
fi

# Widget „Heute“ (ADR 0035, Punkt 8): Android kennt den Empfänger, und die App hat ihren Stand mit der Hauptquest
# abgelegt; expo-widgets hält ihn in den SharedPreferences. Timer auf dem Sperrbildschirm (Punkt 9): Die Fokus-Session
# vom Ende des Ablaufs läuft noch, ihre Benachrichtigung trägt die Kennung von expo-widgets.
provider=$(adb shell dumpsys appwidget | tr -d '\r' | grep -c 'HeuteProvider' || true)
widget=$(adb shell "cat $DATA/shared_prefs/expo.modules.widgets.xml 2>/dev/null" | tr -d '\r' | grep '__expo_widgets_Heute_props' || true)
timer=$(adb shell dumpsys notification --noredact | tr -d '\r' | grep -c 'expo_widgets_notification:Timer:focus' || true)
if [ "$provider" = "0" ] || ! grep -q 'Hauptquest' <<< "$widget" || [ "$timer" = "0" ]; then
  shown=$(grep -q 'Hauptquest' <<< "$widget" && echo "mit Hauptquest" || echo "ohne Hauptquest")
  echo "::error::Widget oder Timer fehlen: $provider Einträge des Empfängers, Stand des Widgets $shown, $timer Fokus-Timer"
  exit 1
fi

node e2e/android/second-device.mjs "$ACCOUNT" "Quest vom zweiten Geraet"
maestro test --format junit --output "$LOGS/maestro-2.xml" e2e/android/abgleich-und-abmelden.yaml
report "Quest des zweiten Geräts ist auf dem Android-Gerät angekommen; Abmelden zeigt die Anmeldung"

sleep 2
left=$(adb shell "ls $DATA/databases/shinka/ 2>/dev/null" | tr -d '\r' | grep -c '\.sqlite' || true)
prefs=$(adb shell "cat $DATA/shared_prefs/*.xml 2>/dev/null" | tr -d '\r' | grep -c 'shinka\.' || true)
if [ "$left" != "0" ] || [ "$prefs" != "0" ]; then
  echo "::error::Nach dem Abmelden liegen noch Daten auf dem Gerät: $left Datenbankdateien, $prefs Werte"
  adb shell "ls -la $DATA/databases $DATA/databases/shinka $DATA/shared_prefs" || true
  exit 1
fi
report "Nach dem Abmelden: keine Datenbankdatei und kein Wert der App mehr auf dem Gerät (vorher $before Werte)"
reminders=$(adb shell "cat $DATA/shared_prefs/*.xml 2>/dev/null" | tr -d '\r' | grep -c 'notification_request-' || true)
if [ "$reminders" != "0" ]; then
  echo "::error::Nach dem Abmelden sind noch $reminders Benachrichtigungen geplant"
  exit 1
fi
report "Benachrichtigungen auf Android: vorher $planned geplante Erinnerung, nach dem Abmelden keine geplante Benachrichtigung mehr"
widget=$(adb shell "cat $DATA/shared_prefs/expo.modules.widgets.xml 2>/dev/null" | tr -d '\r' | grep '__expo_widgets_Heute_props' || true)
timers=$(adb shell dumpsys notification --noredact | tr -d '\r' | grep -c 'expo_widgets_notification:Timer' || true)
if grep -q 'Hauptquest' <<< "$widget" || ! grep -q 'Öffne SHINKA' <<< "$widget" || [ "$timers" != "0" ]; then
  echo "::error::Nach dem Abmelden zeigt das Widget noch das Konto oder der Sperrbildschirm noch $timers Timer"
  exit 1
fi
report "Widget und Timer auf Android: HeuteProvider angemeldet, Stand mit Hauptquest, Fokus-Timer auf dem Sperrbildschirm; nach dem Abmelden Stand ohne Konto und kein Timer"

# Schritt 11, Teil 2 (ADR 0043): mit der größten Schrift von Android (1,3) wieder anmelden und die wichtigsten
# Screens samt aller vier Lenses öffnen. Jeder Screen muss sein Erkennungszeichen zeigen, und jedes anklickbare
# Element der App braucht einen Namen für TalkBack (namen-pruefen.mjs). Fotos und Abbilder der Screens liegen unter
# LOGS; die CI lädt sie als Artefakt hoch.
probe=$(node e2e/android/namen-pruefen.mjs --selbstprobe)
report "$probe"
adb shell settings put system font_scale 1.3
scale=$(adb shell settings get system font_scale | tr -d '\r')
if [ "$scale" != "1.3" ]; then
  echo "::error::Die Schriftgröße des Systems steht auf $scale statt 1.3"
  exit 1
fi
adb shell am force-stop app.shinka
maestro test -e ACCOUNT="$ACCOUNT" --format junit --output "$LOGS/maestro-schrift.xml" e2e/android/grosse-schrift-anmelden.yaml
# uiautomator braucht die Automatisierung von Android für sich; der Treiber von Maestro hielte sie sonst noch fest.
adb shell am force-stop dev.mobile.maestro > /dev/null 2>&1 || true
adb shell am force-stop dev.mobile.maestro.test > /dev/null 2>&1 || true
id_of() { docker exec postgres psql -U shinka -d shinka -tAc "$1" | tr -d '[:space:]'; }
fitness=$(id_of "SELECT id FROM quests WHERE title = 'Rudern' AND lens = 'fitness' LIMIT 1")
dev=$(id_of "SELECT id FROM quests WHERE title = 'feature/android-login mergen' AND lens = 'dev' LIMIT 1")
language=$(id_of "SELECT id FROM quests WHERE lens = 'language' LIMIT 1")
knowledge=$(id_of "SELECT id FROM quests WHERE title = 'Buch Clean Code lesen 300 Seiten' AND lens = 'knowledge' LIMIT 1")
campaign=$(id_of "SELECT id FROM campaigns WHERE title = 'Halbmarathon laufen' LIMIT 1")
mission=$(id_of "SELECT id FROM missions WHERE title = 'Grundlagenausdauer' LIMIT 1")
for value in "$fitness" "$dev" "$language" "$knowledge" "$campaign" "$mission"; do
  if [ -z "$value" ]; then
    echo "::error::Für die Prüfung mit großer Schrift fehlt eine Quest, Kampagne oder Mission beim Server"
    exit 1
  fi
done
checked=()
maestro_shown=""
# Liest den Bildschirm. Zuerst über uiautomator; das liefert nichts, solange sich etwas bewegt, etwa die laufende Uhr
# einer Einheit in der Fitness-Lens. Dann über `maestro hierarchy`, dessen Treiber danach wieder weichen muss.
read_screen() {
  local file="$1" marker="$2"
  for _ in $(seq 1 5); do
    if timeout 30 adb shell uiautomator dump /sdcard/schrift.xml > /dev/null 2>&1 &&
      timeout 20 adb pull /sdcard/schrift.xml "$file.xml" > /dev/null 2>&1 &&
      grep -qE "resource-id=\"$marker\"" "$file.xml"; then
      source_of_screen="uiautomator"
      screen_file="$file.xml"
      return 0
    fi
    sleep 2
  done
  for _ in $(seq 1 2); do
    if JAVA_HOME="${JAVA_HOME_17_X64:-${JAVA_HOME:-}}" timeout 120 maestro hierarchy > "$file.json" 2> /dev/null && grep -qE "\"resource-id\" *: *\"$marker\"" "$file.json"; then
      adb shell am force-stop dev.mobile.maestro > /dev/null 2>&1 || true
      adb shell am force-stop dev.mobile.maestro.test > /dev/null 2>&1 || true
      if [ -z "$maestro_shown" ]; then
        maestro_shown=yes
        echo "Anfang eines Abbilds von maestro hierarchy:"
        head -c 1500 "$file.json"
        echo
      fi
      source_of_screen="Maestro"
      screen_file="$file.json"
      return 0
    fi
    sleep 3
  done
  adb shell am force-stop dev.mobile.maestro > /dev/null 2>&1 || true
  adb shell am force-stop dev.mobile.maestro.test > /dev/null 2>&1 || true
  return 1
}
# Öffnet einen Screen über seinen Link (leer: der Screen ist schon offen), wartet auf seine Kennung und prüft ihn.
screen() {
  local name="$1" link="$2" marker="$3" file="$LOGS/schrift-$1"
  if [ -n "$link" ]; then
    adb shell am start -W -a android.intent.action.VIEW -d "$link" -p app.shinka > /dev/null
  fi
  sleep 2
  if ! read_screen "$file" "$marker"; then
    local ids
    ids=$(cat "$file".xml "$file".json 2> /dev/null | grep -oE 'resource-id"? *[=:] *"[^"]+"' | grep -v systemui | head -25 | tr '\n' ' ' || true)
    echo "::error title=Große Schrift::$name zeigt nach dem Öffnen nicht $marker; gefunden: $ids"
    exit 1
  fi
  adb exec-out screencap -p > "$LOGS/schrift-$name.png" || true
  local result
  if ! result=$(node e2e/android/namen-pruefen.mjs "$screen_file" "$name"); then
    echo "::error title=TalkBack::$result (gelesen über $source_of_screen)"
    exit 1
  fi
  report "$result (gelesen über $source_of_screen)"
  checked+=("$result")
}
screen Home "" home
screen Quests "shinka://quests" capture-open
screen Progress "shinka://progress" progress
screen Explore "shinka://explore" explore
screen Profil "shinka://profile" profile
# Lenses, Kampagne und Mission liegen über den Tabs; nach jedem geht es mit „Zurück“ wieder hinunter.
for target in "Fitness-Lens|shinka://quest/$fitness|fitness-lens" "Dev-Lens|shinka://quest/$dev|dev-lens" \
  "Sprach-Lens|shinka://quest/$language|language-lens" "Wissens-Lens|shinka://quest/$knowledge|knowledge-lens" \
  "Kampagne|shinka://campaigns/$campaign|campaign-title" "Mission|shinka://missions/$mission|mission-title"; do
  IFS='|' read -r name link marker <<< "$target"
  screen "$name" "$link" "$marker"
  adb shell input keyevent KEYCODE_BACK
  sleep 2
done
adb shell settings put system font_scale 1.0
report "Mit Schriftgröße 1,3 alle ${#checked[@]} Screens geöffnet; $(IFS='; '; echo "${checked[*]}")"
