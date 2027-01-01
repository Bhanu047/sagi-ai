#!/bin/bash
# Sets up Sagi on a Mac, for the current user only. No password needed.
set -euo pipefail
[ "$(uname -s)" = Darwin ] || { echo "This setup is for Mac. On Windows, use install.ps1."; exit 1; }

DEST="$HOME/Library/Application Support/Sagi"
APP="$HOME/Applications/Sagi AI.app"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
case "$(uname -m)" in
  arm64)  CPU=arm64; SPEECH=arm64; SPEECH_SUM=365e4c9f864d9a8e902d5610836aca8f19fb4d2e3312393fe528ff4536d53b9b ;;
  x86_64) CPU=amd64; SPEECH=x64;   SPEECH_SUM=a5e6030b203f60d55978371eadb20722897ee233b273606c9914785b28e97473 ;;
  *) echo "This kind of Mac is not supported."; exit 1 ;;
esac

# Use the files next to this script, or download the project when the script runs by itself.
SRC="$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" 2>/dev/null && pwd || true)"
if [ ! -f "$SRC/mac/sagi-helper-$CPU" ]; then
  echo "Downloading Sagi..."
  mkdir "$TMP/new"
  # The newest version and its checksum come from GitHub. A damaged or changed download is not used.
  # GitHub's API answers only 60 times an hour per internet address (an office or a VPN shares one). Then the plain file
  # with the fingerprints, which is a normal download, gives the same.
  TAG=-; SUM=-
  if INFO="$(curl -fsSL --retry 2 https://api.github.com/repos/Bhanu047/sagi-ai/releases/latest 2>/dev/null)"; then
    read -r TAG SUM <<<"$(osascript -l JavaScript -e 'function run(a){const r=JSON.parse(a[0]),x=(r.assets||[]).find(y=>y.name==="Sagi-Mac.tar.gz");return (r.tag_name||"-")+" "+((x&&x.digest)||"-")}' "$INFO" 2>/dev/null)"
  fi
  if ! [[ "$TAG" =~ ^v[0-9]+$ && "$SUM" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    SUMS="$(curl -fsSL --retry 3 https://github.com/Bhanu047/sagi-ai/releases/latest/download/SHA256SUMS.txt)" || { echo "Sagi could not be reached. Check your internet connection."; exit 1; }
    TAG="$(printf '%s\n' "$SUMS" | head -1 | tr -d '\r')"; SUM="sha256:$(printf '%s\n' "$SUMS" | tr -d '\r' | awk '$2=="Sagi-Mac.tar.gz"||$2=="*Sagi-Mac.tar.gz"{print $1}' | head -1)"
  fi
  [[ "$TAG" =~ ^v[0-9]+$ && "$SUM" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "The newest version is not ready yet. Please try again later."; exit 1; }
  curl -fL --retry 3 --progress-bar -o "$TMP/sagi.tar.gz" "https://github.com/Bhanu047/sagi-ai/releases/download/$TAG/Sagi-Mac.tar.gz"
  [ "sha256:$(shasum -a 256 "$TMP/sagi.tar.gz" | cut -d' ' -f1)" = "$SUM" ] || { echo "The download was damaged. Please try again."; exit 1; }
  tar xzf "$TMP/sagi.tar.gz" -C "$TMP/new"
  SRC="$TMP/new"
fi

# Stop an older copy. The new files go into a new folder first, with a copy of the old folder so chats and settings stay.
# The old copy stays as Sagi.old until the Sagi files and app icon are in place; a failure before that puts it back.
pkill -f "$DEST/sagi-helper" 2>/dev/null || true
mkdir -p "$HOME/Applications"
STAGE="$DEST.new"; OLD="$DEST.old"; SWAPPED=0; DONE=0
rollback() {
  if [ "$SWAPPED" = 1 ]; then
    rm -rf "$DEST"
    if [ -d "$OLD" ]; then mv "$OLD" "$DEST"; fi
    SWAPPED=0
  else
    rm -rf "$STAGE"
    if [ -d "$OLD" ] && [ ! -d "$DEST" ]; then mv "$OLD" "$DEST"; fi
  fi
}
finish() {
  rc=$?
  rm -rf "$TMP"
  if [ "$rc" != 0 ] && [ "$DONE" = 0 ]; then rollback; else rm -rf "$OLD" "$STAGE"; fi
}
trap finish EXIT
# If a previous update stopped between the two moves, put the owner's old folder back first.
if [ ! -d "$DEST" ] && [ -d "$OLD" ]; then mv "$OLD" "$DEST"; fi
rm -rf "$STAGE" "$OLD"
mkdir -p "$STAGE/voice" "$STAGE/speak"
if [ -d "$DEST" ]; then cp -a "$DEST/." "$STAGE/"; fi
rm -rf "$STAGE/www"
cp -R "$SRC/www" "$STAGE/"
cp "$SRC/Sagi.modelfile" "$SRC/LICENSE" "$STAGE/"
cp -R "$SRC/speak/espeak-ng-data" "$SRC/speak/"*.txt "$STAGE/speak/"
cp "$SRC/mac/sagi-helper-$CPU" "$STAGE/sagi-helper"
chmod +x "$STAGE/sagi-helper"
[ -s "$STAGE/www/index.html" ] && [ -x "$STAGE/sagi-helper" ] || { echo "The new files are not complete. Please try again."; exit 1; }
if [ -d "$DEST" ]; then mv "$DEST" "$OLD"; fi
mv "$STAGE" "$DEST"
SWAPPED=1
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

# The app icon in your own Applications folder.
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$SRC/mac/sagi.icns" "$APP/Contents/Resources/sagi.icns"
RUN=sagi
# Someone who already uses Sagi in the browser window keeps it, because their chats are stored there.
if [ -f "$SRC/mac/SagiWindow" ] && [ ! -f "$APP/Contents/MacOS/sagi" ] && [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ]; then
  pkill -f "$APP/Contents/MacOS/SagiWindow" 2>/dev/null || true
  cp "$SRC/mac/SagiWindow" "$APP/Contents/MacOS/SagiWindow"; chmod +x "$APP/Contents/MacOS/SagiWindow"; RUN=SagiWindow
else
  # Older Macs open Sagi in a browser window.
cat > "$APP/Contents/MacOS/sagi" <<'APPRUN'
#!/bin/bash
nohup "$HOME/Library/Application Support/Sagi/sagi-helper" >/dev/null 2>&1 &
APPRUN
chmod +x "$APP/Contents/MacOS/sagi"
fi
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Sagi AI</string>
<key>CFBundleDisplayName</key><string>Sagi AI</string>
<key>CFBundleIdentifier</key><string>ai.sagi.app</string>
<key>CFBundleExecutable</key><string>$RUN</string>
<key>CFBundleIconFile</key><string>sagi</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
$([ "$RUN" = sagi ] && echo "<key>LSUIElement</key><true/>")
<key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>Sagi listens when you talk to her. The sound stays on this Mac.</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true
[ "$RUN" = SagiWindow ] && codesign --force --deep -s - "$APP" 2>/dev/null || true
echo "Added Sagi AI to the Applications folder in your home folder."
# The new version is in place now. Later steps (Ollama, voice files) must not roll it back.
DONE=1

# The AI engine. Without it Sagi cannot think, so the setup puts it in when it is missing. No password needed.
find_ollama() {
  command -v ollama 2>/dev/null && return
  for a in /Applications "$HOME/Applications"; do [ -x "$a/Ollama.app/Contents/Resources/ollama" ] && { echo "$a/Ollama.app/Contents/Resources/ollama"; return; }; done
  true
}
OLLAMA="$(find_ollama)"
if [ -z "$OLLAMA" ] && [ -z "${SAGI_NO_OLLAMA:-}" ]; then
  echo "Installing Ollama, the AI engine (about 200 MB)..."
  if curl -fL --retry 3 --connect-timeout 30 --progress-bar -o "$TMP/Ollama.dmg" https://ollama.com/download/Ollama.dmg \
     && hdiutil attach -nobrowse -readonly -quiet -mountpoint "$TMP/dmg" "$TMP/Ollama.dmg"; then
    # Only the real Ollama, signed by its maker and checked by Apple, is used.
    # Ollama is made by Infra Technologies, Inc. This is their team number at Apple, and Apple must have checked the app.
    if codesign --verify --deep --strict "$TMP/dmg/Ollama.app" 2>/dev/null && codesign -dv "$TMP/dmg/Ollama.app" 2>&1 | grep -qx 'TeamIdentifier=3MU9H2V9Y9' && spctl -a -t exec "$TMP/dmg/Ollama.app" 2>/dev/null; then
      TO=/Applications; [ -w "$TO" ] || TO="$HOME/Applications"; mkdir -p "$TO"
      rm -rf "$TO/Ollama.app"; cp -R "$TMP/dmg/Ollama.app" "$TO/" && echo "Ollama is installed."
    else echo "The downloaded Ollama is not signed by its maker, so it was not installed."; fi
    hdiutil detach -quiet "$TMP/dmg" || true
  else echo "Ollama could not be downloaded."; fi
  OLLAMA="$(find_ollama)"
  [ -n "$OLLAMA" ] || echo "Install Ollama from https://ollama.com/download, then run this setup again."
fi
if [ -n "$OLLAMA" ]; then
  # Older versions have a known security hole. Ollama updates itself, but it can be switched off.
  V="$("$OLLAMA" --version 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 || true)"
  if [ -n "$V" ] && [ "${V%%.*}" = 0 ] && [ "$(echo "$V" | cut -d. -f2)" -lt 35 ]; then echo "Your Ollama is old ($V). Update it from https://ollama.com/download: newer versions fix a security problem."; fi
  if ! "$OLLAMA" list >/dev/null 2>&1; then open -ga "${OLLAMA%/Contents/Resources/ollama}" 2>/dev/null || open -ga Ollama 2>/dev/null || true; for _ in $(seq 30); do "$OLLAMA" list >/dev/null 2>&1 && break; sleep 2; done; fi
  if ! "$OLLAMA" list 2>/dev/null | grep -q '^sagi:' && [ -z "${SAGI_NO_MODEL:-}" ]; then
    # The big AI does not fit in 8 GB of memory: it would be very slow, or stop. Such a Mac gets the smaller one of the same family.
    MODEL="$DEST/Sagi.modelfile"; SIZE="about 7 GB"
    if [ "$(sysctl -n hw.memsize 2>/dev/null || echo 99999999999)" -lt 12000000000 ]; then MODEL="$TMP/Sagi.modelfile"; SIZE="about 4 GB"; sed 's/^FROM qwen3.5:9b/FROM qwen3.5:4b/' "$DEST/Sagi.modelfile" > "$MODEL"; echo "This Mac has 8 GB of memory, so Sagi uses her smaller AI."; fi
    echo "Setting up the Sagi model. The first time, this downloads $SIZE. If it stops, run this setup again: it goes on where it was."
    "$OLLAMA" create sagi -f "$MODEL" || echo "The model is not ready yet. Open Ollama, then run this setup again."
  fi
fi

# Voice files, downloaded once and checked.
sum_ok() { [ -f "$1" ] && [ "$(shasum -a 256 "$1" | cut -d' ' -f1)" = "$2" ]; }
BAD=0
fetch() { # file, address, checksum
  sum_ok "$1" "$3" && return 0
  echo "Downloading $(basename "$1") ..."
  # A lost connection goes on where it stopped.
  for i in 1 2 3 4 5; do curl -fL --retry 3 --connect-timeout 30 --speed-limit 1000 --speed-time 60 -C - --progress-bar -o "$1.part" "$2" && break; sleep $((i * 3)); done
  if sum_ok "$1.part" "$3"; then mv -f "$1.part" "$1"; else rm -f "$1.part"; BAD=1; echo "Could not get $(basename "$1")."; fi
}
if [ "$(cat "$DEST/speak/engine.txt" 2>/dev/null || true)" != "$SPEECH_SUM" ]; then
  fetch "$TMP/speech.tar.bz2" "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.0/sherpa-onnx-v1.13.0-osx-$SPEECH-shared.tar.bz2" "$SPEECH_SUM"
  if [ -f "$TMP/speech.tar.bz2" ]; then
    tar xjf "$TMP/speech.tar.bz2" -C "$TMP"
    cp -f "$TMP/sherpa-onnx-v1.13.0-osx-$SPEECH-shared/lib/"libonnxruntime*.dylib "$TMP/sherpa-onnx-v1.13.0-osx-$SPEECH-shared/lib/libsherpa-onnx-c-api.dylib" "$DEST/speak/"
    echo "$SPEECH_SUM" > "$DEST/speak/engine.txt"
  fi
fi
HF=https://huggingface.co/csukuangfj
W=$HF/sherpa-onnx-whisper-small/resolve/main
K=$HF/kokoro-multi-lang-v1_0/resolve/main
fetch "$DEST/voice/small-tokens.txt"        "$W/small-tokens.txt"        b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126
fetch "$DEST/voice/small-encoder.int8.onnx" "$W/small-encoder.int8.onnx" 4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9
fetch "$DEST/voice/small-decoder.int8.onnx" "$W/small-decoder.int8.onnx" acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee
fetch "$DEST/speak/voices.bin"              "$K/voices.bin"              1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29
fetch "$DEST/speak/model.onnx"              "$K/model.onnx"              b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11
if [ "$BAD" = 1 ]; then echo "A voice download did not finish. Sagi still works for typing. Run this setup again to retry."; else echo "Voice is ready."; fi

if [ -z "${SAGI_NO_OPEN:-}" ]; then echo "Opening Sagi..."; open "$APP" || true; fi
