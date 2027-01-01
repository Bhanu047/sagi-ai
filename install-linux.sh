#!/bin/bash
# Sets up Sagi on Linux, made for Linux Mint with XFCE. For the current user: Sagi's files stay in your home folder.
# The password is asked only for small programs from Linux Mint's own software list, and for Ollama, the AI engine.
set -euo pipefail
[ "$(uname -s)" = Linux ] || { echo "This setup is for Linux. On a Mac, use install.sh. On Windows, use install.ps1."; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo "Sagi for Linux needs a normal PC (x86-64), like the ones Linux Mint is made for."; exit 1; }
[ "$(id -u)" != 0 ] || [ -n "${SAGI_ALLOW_ROOT:-}" ] || { echo "Please run this setup as yourself, not with sudo. It asks for the password itself when it needs it."; exit 1; }

DEST="$HOME/.local/share/sagi-ai"
MENU="$HOME/.local/share/applications/sagi-ai.desktop"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
SPEECH_SUM=4f6d6d406819cc6637a3c940454de6f0592c46a2423224407da23883b25e73ac
# A terminal can ask for the password, also when this script comes through "curl ... | bash".
# The Update button runs it without one: then nothing asks.
ASK=0; ( : < /dev/tty ) 2>/dev/null && ASK=1

# Use the files next to this script, or download the newest Sagi when the script runs by itself.
SRC="$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" 2>/dev/null && pwd || true)"
if [ ! -f "$SRC/linux/sagi-helper" ]; then
  echo "Downloading Sagi..."
  mkdir "$TMP/new"
  # The newest version and its checksum come from GitHub. A damaged or changed download is not used.
  # GitHub's API answers only 60 times an hour per internet address (an office or a VPN shares one). Then the plain file
  # with the fingerprints, which is a normal download, gives the same.
  TAG=-; SUM=-
  if INFO="$(curl -fsSL --retry 2 https://api.github.com/repos/Bhanu047/sagi-ai/releases/latest 2>/dev/null)"; then
    TAG="$(printf '%s' "$INFO" | grep -oE '"tag_name": *"v[0-9]+"' | head -1 | grep -oE 'v[0-9]+' || true)"
    SUM="$(printf '%s' "$INFO" | tr -d '\n' | grep -oE '"name": *"Sagi-Linux\.tar\.gz"[^}]*"digest": *"sha256:[0-9a-f]{64}"' | grep -oE 'sha256:[0-9a-f]{64}' | head -1 || true)"
  fi
  if ! [[ "$TAG" =~ ^v[0-9]+$ && "$SUM" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    SUMS="$(curl -fsSL --retry 3 https://github.com/Bhanu047/sagi-ai/releases/latest/download/SHA256SUMS.txt)" || { echo "Sagi could not be reached. Check your internet connection."; exit 1; }
    TAG="$(printf '%s\n' "$SUMS" | head -1 | tr -d '\r')"; SUM="sha256:$(printf '%s\n' "$SUMS" | tr -d '\r' | awk '$2=="Sagi-Linux.tar.gz"||$2=="*Sagi-Linux.tar.gz"{print $1}' | head -1)"
  fi
  [[ "$TAG" =~ ^v[0-9]+$ && "$SUM" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Sagi for Linux is not ready yet. Please try again later."; exit 1; }
  curl -fL --retry 3 --progress-bar -o "$TMP/sagi.tar.gz" "https://github.com/Bhanu047/sagi-ai/releases/download/$TAG/Sagi-Linux.tar.gz"
  [ "sha256:$(sha256sum "$TMP/sagi.tar.gz" | cut -d' ' -f1)" = "$SUM" ] || { echo "The download was damaged or changed, so it was not used. Please try again."; exit 1; }
  tar xzf "$TMP/sagi.tar.gz" -C "$TMP/new"
  SRC="$TMP/new"
fi

# Small programs Sagi uses for the desktop: windows, typing, the clipboard, music, notifications and the keyring.
# All come from Linux Mint's own software list.
need=()
for p in wmctrl:wmctrl xdotool:xdotool xprop:x11-utils xclip:xclip playerctl:playerctl notify-send:libnotify-bin secret-tool:libsecret-tools pactl:pulseaudio-utils gio:libglib2.0-bin curl:curl; do
  command -v "${p%%:*}" >/dev/null 2>&1 || need+=("${p#*:}")
done
# Sagi's window, and reading websites, need a browser of the Chromium kind. Firefox cannot be an app window.
BROWSER=""
for b in google-chrome-stable google-chrome chromium chromium-browser brave-browser microsoft-edge-stable vivaldi-stable; do command -v "$b" >/dev/null 2>&1 && { BROWSER="$b"; break; }; done
if [ -z "$BROWSER" ]; then
  if apt-cache show chromium >/dev/null 2>&1; then need+=(chromium); elif apt-cache show chromium-browser >/dev/null 2>&1; then need+=(chromium-browser); fi
fi
if [ ${#need[@]} -gt 0 ] && [ -z "${SAGI_NO_APT:-}" ]; then
  if [ "$ASK" = 1 ] && command -v apt-get >/dev/null 2>&1; then
    echo "Sagi needs these programs from Linux Mint's software list: ${need[*]}"
    echo "Your password is asked once, to install them."
    sudo apt-get install -y "${need[@]}" < /dev/tty || echo "Some programs could not be installed. Sagi works, but a few things like typing into other apps may not."
  else
    echo "Later, install these for everything to work: sudo apt install ${need[*]}"
  fi
fi

# Sagi's own files. They go into a new folder first, with a copy of the old folder so chats and settings stay.
# The old copy stays as sagi-ai.old until the Sagi files and app menu are in place; a failure before that puts it back.
pkill -f "$DEST/sagi-helper" 2>/dev/null || true
mkdir -p "$(dirname "$MENU")"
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
cp "$SRC/www/icon.png" "$STAGE/sagi.png"
cp -R "$SRC/speak/espeak-ng-data" "$SRC/speak/"*.txt "$STAGE/speak/"
cp "$SRC/linux/sagi-helper" "$STAGE/sagi-helper"
chmod +x "$STAGE/sagi-helper"
cp "$SRC/install-linux.sh" "$STAGE/" 2>/dev/null || true
[ -s "$STAGE/www/index.html" ] && [ -x "$STAGE/sagi-helper" ] || { echo "The new files are not complete. Please try again."; exit 1; }
if [ -d "$DEST" ]; then mv "$DEST" "$OLD"; fi
mv "$STAGE" "$DEST"
SWAPPED=1

# Sagi in the app menu (Whisker menu in XFCE). The window class makes the panel show her icon.
q() { printf '%s' "$1" | sed 's/[\\"`$]/\\&/g'; }
cat > "$MENU" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Sagi AI
GenericName=Personal AI assistant
Comment=Your own AI that runs on this computer
Exec="$(q "$DEST/sagi-helper")"
Icon=$DEST/sagi.png
Terminal=false
Categories=Utility;Office;
Keywords=AI;assistant;voice;chat;
StartupWMClass=SagiAI
StartupNotify=true
DESKTOP
chmod +x "$MENU"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$(dirname "$MENU")" 2>/dev/null || true
# Sagi starts with the computer only when that is turned on in her settings. If it was on, it points to the new files.
[ -f "$HOME/.config/autostart/sagi-ai.desktop" ] && sed -i "s#^Exec=.*#Exec=\"$(q "$DEST/sagi-helper")\" -background#" "$HOME/.config/autostart/sagi-ai.desktop"
echo "Added Sagi AI to the app menu."
# The new version is in place now. Later steps (Ollama, model, voice files) must not roll it back.
DONE=1

# The AI engine. Without it Sagi cannot think.
OLLAMA="$(command -v ollama || true)"
if [ -z "$OLLAMA" ] && [ -z "${SAGI_NO_OLLAMA:-}" ]; then
  if [ "$ASK" = 1 ]; then
    echo "Installing Ollama, the AI engine, with its official setup from ollama.com. Your password may be asked."
    curl -fsSL https://ollama.com/install.sh -o "$TMP/ollama-install.sh" && sh "$TMP/ollama-install.sh" < /dev/tty || echo "Ollama could not be installed."
    OLLAMA="$(command -v ollama || true)"
  fi
  [ -n "$OLLAMA" ] || echo "Install Ollama from https://ollama.com/download/linux, then run this setup again."
fi
if [ -n "$OLLAMA" ]; then
  V="$("$OLLAMA" --version 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 || true)"
  if [ -n "$V" ] && [ "${V%%.*}" = 0 ] && [ "$(echo "$V" | cut -d. -f2)" -lt 35 ]; then echo "Your Ollama is old ($V). Update it: newer versions fix a security problem."; fi
  if ! "$OLLAMA" list >/dev/null 2>&1; then (nohup "$OLLAMA" serve >/dev/null 2>&1 &); for _ in $(seq 30); do "$OLLAMA" list >/dev/null 2>&1 && break; sleep 2; done; fi
  if ! "$OLLAMA" list 2>/dev/null | grep -q '^sagi:' && [ -z "${SAGI_NO_MODEL:-}" ]; then
    # The big AI does not fit in 8 GB of memory: it would be very slow, or stop. Such a computer gets the smaller one of the same family.
    MODEL="$DEST/Sagi.modelfile"; SIZE="about 7 GB"
    if [ "$(awk '/^MemTotal:/{print $2}' /proc/meminfo)" -lt 12000000 ]; then MODEL="$TMP/Sagi.modelfile"; SIZE="about 4 GB"; sed 's/^FROM qwen3.5:9b/FROM qwen3.5:4b/' "$DEST/Sagi.modelfile" > "$MODEL"; echo "This computer has less than 12 GB of memory, so Sagi uses her smaller AI."; fi
    echo "Setting up the Sagi model. The first time, this downloads $SIZE. If it stops, run this setup again: it goes on where it was."
    "$OLLAMA" create sagi -f "$MODEL" || echo "The model is not ready yet. Run this setup again."
  fi
fi

# Voice files, downloaded once and checked.
sum_ok() { [ -f "$1" ] && [ "$(sha256sum "$1" | cut -d' ' -f1)" = "$2" ]; }
BAD=0
fetch() { # file, address, checksum
  sum_ok "$1" "$3" && return 0
  echo "Downloading $(basename "$1") ..."
  for i in 1 2 3 4 5; do curl -fL --retry 3 --connect-timeout 30 --speed-limit 1000 --speed-time 60 -C - --progress-bar -o "$1.part" "$2" && break; sleep $((i * 3)); done
  if sum_ok "$1.part" "$3"; then mv -f "$1.part" "$1"; else rm -f "$1.part"; BAD=1; echo "Could not get $(basename "$1")."; fi
}
if [ "$(cat "$DEST/speak/engine.txt" 2>/dev/null || true)" != "$SPEECH_SUM" ]; then
  fetch "$TMP/speech.tar.bz2" "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.0/sherpa-onnx-v1.13.0-linux-x64-shared.tar.bz2" "$SPEECH_SUM"
  if [ -f "$TMP/speech.tar.bz2" ]; then
    tar xjf "$TMP/speech.tar.bz2" -C "$TMP"
    cp -f "$TMP/sherpa-onnx-v1.13.0-linux-x64-shared/lib/libonnxruntime.so" "$TMP/sherpa-onnx-v1.13.0-linux-x64-shared/lib/libsherpa-onnx-c-api.so" "$DEST/speak/"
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

echo "Sagi is ready. Open her from the app menu: Sagi AI."
if [ -z "${SAGI_NO_OPEN:-}" ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then (nohup "$DEST/sagi-helper" >/dev/null 2>&1 &); fi
