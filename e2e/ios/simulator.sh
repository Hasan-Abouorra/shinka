#!/usr/bin/env bash
# iOS im Simulator (ADR 0044): installiert den Bau aus xcodebuild auf dem ersten iPhone der neuesten iOS-Laufzeit,
# startet die App und prüft, dass sie nach 30 Sekunden noch läuft und kein JavaScript-Fehler sie beendet hat. Ein
# Bildschirmfoto, das Protokoll der App und bei einem Absturz die Berichte landen in LOGS.
# Aufruf: bash e2e/ios/simulator.sh <Pfad zur .app>
set -euo pipefail
APP="${1:?Pfad zur .app fehlt}"
LOGS="${LOGS:-/tmp/ios-logs}"
mkdir -p "$LOGS"
notice() { echo "::notice title=iOS im Simulator::$1"; }
fail() {
  echo "::error title=iOS im Simulator::$1"
  exit 1
}

# SQLCipher steckt im Bau, wenn eine Datei der App seinen Namen trägt (op-sqlite baut es statisch ein).
hits=$(grep -rlai 'sqlcipher' "$APP" | wc -l | tr -d ' ')
[ "$hits" != "0" ] || fail "Im Bau steckt kein SQLCipher"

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
xcrun simctl boot "$udid" 2> /dev/null || true
xcrun simctl bootstatus "$udid" -b > /dev/null
xcrun simctl install "$udid" "$APP"
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")
executable=$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$APP/Info.plist")
launched=$(xcrun simctl launch "$udid" "$bundle")
pid="${launched##*: }"
sleep 30
xcrun simctl io "$udid" screenshot "$LOGS/ios-start.png" > /dev/null 2>&1 || true
xcrun simctl spawn "$udid" log show --style compact --last 2m --predicate "process == \"$executable\"" > "$LOGS/ios-log.txt" 2>&1 || true
if ! kill -0 "$pid" 2> /dev/null; then
  cp ~/Library/Logs/DiagnosticReports/"$executable"*.ips "$LOGS/" 2> /dev/null || true
  fail "$executable ($bundle) lief 30 Sekunden nach dem Start auf $name ($runtime) nicht mehr; Berichte und Protokoll unter LOGS"
fi
if grep -qE 'Unhandled JS Exception|RCTFatal|Invariant Violation' "$LOGS/ios-log.txt"; then
  fail "$executable meldet einen Fehler in JavaScript: $(grep -m1 -E 'Unhandled JS Exception|RCTFatal|Invariant Violation' "$LOGS/ios-log.txt" | cut -c1-300)"
fi
notice "$executable ($bundle) läuft 30 Sekunden nach dem Start auf $name ($runtime) ohne Fehler in JavaScript; SQLCipher in $hits Dateien des Baus; $(du -sh "$APP" | cut -f1) groß"
