#!/usr/bin/env bash
# iOS im Simulator (ADR 0044): installiert den Bau aus xcodebuild auf dem ersten iPhone der neuesten iOS-Laufzeit,
# startet die App und prüft, dass sie nach 30 Sekunden noch läuft und kein JavaScript-Fehler sie beendet hat. Ein
# Bildschirmfoto, das Protokoll der App und bei einem Absturz die Berichte landen in LOGS.
# Aufruf: bash e2e/ios/simulator.sh --hochfahren      fährt den Simulator im Hintergrund hoch, etwa neben dem Bau
#         bash e2e/ios/simulator.sh <Pfad zur .app>   prüft, installiert und startet die App
set -euo pipefail
LOGS="${LOGS:-/tmp/ios-logs}"
mkdir -p "$LOGS"
notice() { echo "::notice title=iOS im Simulator::$1"; }
# Zeigt im Lauf, wie lange jeder Teil dauert; im ersten Lauf brauchte das Skript gut 11 Minuten.
step() { echo "Nach ${SECONDS} s: $1"; }
fail() {
  echo "::error title=iOS im Simulator::$1"
  exit 1
}

# Beide Aufrufe wählen dasselbe Gerät: das erste iPhone der neuesten iOS-Laufzeit.
device=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
def version(runtime):
    return [int(part) for part in runtime.rsplit("iOS-", 1)[1].split("-")]
for runtime in sorted((key for key in devices if ".iOS-" in key), key=version, reverse=True):
    for entry in devices[runtime]:
        if entry["name"].startswith("iPhone"):
            print(entry["udid"], entry["name"], runtime.rsplit(".", 1)[1], sep="|")
            raise SystemExit
raise SystemExit("Kein iPhone im Simulator verfügbar")
')
IFS='|' read -r udid name runtime <<< "$device"

# Das erste Hochfahren dauerte im zweiten Lauf 9 Minuten; im Hintergrund läuft es neben dem Bau.
if [ "${1:-}" = "--hochfahren" ]; then
  nohup xcrun simctl boot "$udid" > "$LOGS/simulator-hochfahren.log" 2>&1 &
  step "$name ($runtime) fährt im Hintergrund hoch"
  exit 0
fi

APP="${1:?Pfad zur .app fehlt}"
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")
executable=$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$APP/Info.plist")

# SQLCipher steckt im Bau, wenn eine Datei der App seinen Namen trägt (op-sqlite baut es statisch ein).
hits=$(grep -rlai 'sqlcipher' "$APP" | wc -l | tr -d ' ')
[ "$hits" != "0" ] || fail "Im Bau steckt kein SQLCipher"
step "SQLCipher in $hits Dateien des Baus gefunden"

# Im Simulator liest der Schlüsselbund die Berechtigungen aus einem Abschnitt der App. Fehlen dort sowohl
# application-identifier als auch keychain-access-groups, verweigert er jeden Zugriff (errSecMissingEntitlement), und
# die App kann weder Sitzung noch Schlüssel der Datenbank lesen. So war es, solange der Bau ohne Signatur lief
# (Bestandsaufnahme, Abschnitt 45).
keys=$(LC_ALL=C grep -aoE '<key>(application-identifier|keychain-access-groups)</key>' "$APP/$executable" | sort -u | sed -E 's#</?key>##g' | tr '\n' ' ' || true)
[ -n "$keys" ] || fail "Dem Bau fehlen die Berechtigungen für den Schlüsselbund; ohne Signatur erzeugt Xcode sie nicht"
step "Berechtigungen für den Schlüsselbund im Bau: $keys"

step "$name ($runtime) wird hochgefahren, falls noch nicht geschehen"
xcrun simctl boot "$udid" 2> /dev/null || true
xcrun simctl bootstatus "$udid" -b > /dev/null
step "$name ist hochgefahren"
xcrun simctl install "$udid" "$APP"
step "App installiert"
launched=$(xcrun simctl launch "$udid" "$bundle")
pid="${launched##*: }"
step "App gestartet als Prozess $pid; 30 Sekunden warten"
sleep 30
xcrun simctl io "$udid" screenshot "$LOGS/ios-start.png" > /dev/null 2>&1 || true
xcrun simctl spawn "$udid" log show --style compact --last 2m --predicate "process == \"$executable\"" > "$LOGS/ios-log.txt" 2>&1 || true
step "Bildschirmfoto und Protokoll gesichert"
# Das Bildschirmfoto verkleinert als JPEG in Base64 im Lauf: So lässt es sich auch ohne Download des Artefakts ansehen.
if [ -s "$LOGS/ios-start.png" ] && sips -s format jpeg -s formatOptions 50 -Z 640 "$LOGS/ios-start.png" --out "$LOGS/ios-start-klein.jpg" > /dev/null 2>&1; then
  echo "::group::Bildschirmfoto nach 30 Sekunden, JPEG in Base64"
  base64 < "$LOGS/ios-start-klein.jpg" | tr -d '\n' | fold -w 200
  echo
  echo "::endgroup::"
fi
if ! kill -0 "$pid" 2> /dev/null; then
  cp ~/Library/Logs/DiagnosticReports/"$executable"*.ips "$LOGS/" 2> /dev/null || true
  fail "$executable ($bundle) lief 30 Sekunden nach dem Start auf $name ($runtime) nicht mehr; Berichte und Protokoll unter LOGS"
fi
if grep -qE 'Unhandled JS Exception|RCTFatal|Invariant Violation' "$LOGS/ios-log.txt"; then
  fail "$executable meldet einen Fehler in JavaScript: $(grep -m1 -E 'Unhandled JS Exception|RCTFatal|Invariant Violation' "$LOGS/ios-log.txt" | cut -c1-300)"
fi
notice "$executable ($bundle) läuft 30 Sekunden nach dem Start auf $name ($runtime) ohne Fehler in JavaScript; SQLCipher in $hits Dateien des Baus; Berechtigungen $keys; $(du -sh "$APP" | cut -f1) groß"
