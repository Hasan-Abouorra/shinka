#!/usr/bin/env bash
# Startet den Android-Emulator für den Test in der CI (ADR 0019) und wartet, bis Android hochgefahren
# ist. Startet er nicht, schreibt das Skript auf, woran es liegen kann: emulator.log und
# emulator-diagnose.txt in LOGS. Die CI zeigt beide als Hinweise, weil ihre Protokolle nicht überall
# lesbar sind.
# Aufruf: bash e2e/android/emulator.sh <api-level> <sekunden bis zum Abbruch>
set -euo pipefail
API="${1:-30}"
TIMEOUT="${2:-900}"
LOGS="${LOGS:-/tmp/e2e-logs}"
SDK="${ANDROID_HOME:?ANDROID_HOME fehlt}"
IMAGE="system-images;android-$API;google_apis;x86_64"
mkdir -p "$LOGS"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/emulator:$SDK/platform-tools:$PATH"
# Ein fester Ort für das virtuelle Gerät: Sonst richten sich avdmanager und emulator nach
# XDG_CONFIG_HOME, das auf den Runnern gesetzt ist, und suchen womöglich an verschiedenen Stellen.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
notice() { echo "::notice title=Emulator::$1"; }

# Der Emulator braucht Zugriff auf KVM; ohne Beschleunigung startet x86_64 nicht.
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules > /dev/null
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm

# Die Platte der Runner ist knapp, und ohne genug freien Platz beendet sich der Emulator sofort
# ("Not enough space to create userdata partition"). Große Werkzeuge des Runner-Images, die dieser
# Job nicht braucht, weichen deshalb.
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  before=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
  sudo rm -rf /usr/share/dotnet /usr/share/swift /opt/ghc /usr/local/.ghcup /opt/hostedtoolcache/CodeQL "$SDK/ndk"
  after=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
  notice "Freier Platz auf der Platte: vorher ${before} GB, nachher ${after} GB"
fi

# Die Werkzeuge des SDK laufen mit Java 17 aus dem Runner, nicht mit Java 25 für die API.
sdk_java="${JAVA_HOME_17_X64:-${JAVA_HOME:-}}"
yes | JAVA_HOME="$sdk_java" sdkmanager --licenses > /dev/null 2>&1 || true
JAVA_HOME="$sdk_java" sdkmanager --install platform-tools emulator "$IMAGE" > "$LOGS/sdkmanager.log" 2>&1
echo no | JAVA_HOME="$sdk_java" avdmanager create avd --force -n shinka -k "$IMAGE" -d pixel > "$LOGS/avdmanager.log" 2>&1
config="$ANDROID_AVD_HOME/shinka.avd/config.ini"
if [ ! -f "$config" ]; then
  echo "::error title=Emulator::avdmanager hat kein Gerät unter $ANDROID_AVD_HOME angelegt: $(find "$HOME" -name config.ini -path '*shinka.avd*' 2>/dev/null | head -3 | tr '\n' ' ')"
  exit 1
fi
sed -i '/^hw\.ramSize=/d; /^hw\.cpu\.ncore=/d; /^disk\.dataPartition\.size=/d; /^hw\.keyboard=/d' "$config"
cat >> "$config" <<'EOF'
hw.ramSize=3072
hw.cpu.ncore=2
disk.dataPartition.size=2048M
hw.keyboard=yes
EOF

notice "$(emulator -version 2>&1 | grep -m1 -i 'emulator version'); $(emulator -accel-check 2>&1 | grep -m1 -i 'kvm'); $(nproc) Kerne, $(free -g | awk '/Mem/ {print $2}') GB Speicher"

nohup emulator -avd shinka -no-window -gpu swiftshader_indirect -no-snapshot -noaudio -no-boot-anim \
  -camera-back none -camera-front none -no-metrics > "$LOGS/emulator.log" 2>&1 < /dev/null &
pid=$!

diagnose() {
  {
    echo "Grund: $1"
    echo "Prozess des Emulators: $(kill -0 "$pid" 2>/dev/null && echo läuft || echo beendet)"
    echo "--- /dev/kvm"; ls -l /dev/kvm 2>&1 || true
    echo "--- adb devices"; timeout 10 adb devices -l 2>&1 || true
    echo "--- Startzustand"; timeout 10 adb shell getprop init.svc.bootanim 2>&1 || true
    timeout 10 adb shell getprop sys.boot_completed 2>&1 || true
    echo "--- Last und Speicher"; uptime; free -m; df -h / | tail -1
    echo "--- Prozesse mit der meisten CPU"; ps -eo pcpu,pmem,comm --sort=-pcpu | head -8
  } > "$LOGS/emulator-diagnose.txt" 2>&1
}

start=$(date +%s)
while true; do
  elapsed=$(( $(date +%s) - start ))
  if ! kill -0 "$pid" 2>/dev/null; then
    diagnose "Der Emulator hat sich nach ${elapsed} s beendet"
    echo "::error title=Emulator::Der Emulator hat sich nach ${elapsed} s beendet"
    exit 1
  fi
  if [ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
    break
  fi
  if [ "$elapsed" -ge "$TIMEOUT" ]; then
    diagnose "Nach ${TIMEOUT} s nicht hochgefahren"
    echo "::error title=Emulator::Nach ${TIMEOUT} s nicht hochgefahren"
    exit 1
  fi
  sleep 5
done

for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$setting" 0
done
notice "Android $API hochgefahren nach $(( $(date +%s) - start )) s"
# Spätere Schritte des Jobs brauchen adb im Suchpfad.
if [ -n "${GITHUB_PATH:-}" ]; then
  echo "$SDK/platform-tools" >> "$GITHUB_PATH"
fi
