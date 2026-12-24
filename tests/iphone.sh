#!/bin/bash
# Builds the iPhone app, tries it in a simulator with the real Qwen, and makes the install file. Runs on a Mac.
set -euo pipefail; cd "$(dirname "$0")/../ios"
ENGINE=b12939; mkdir -p Frameworks
# The engine, built from a fixed version. The ready-made file has no part for the simulator.
if [ ! -d Frameworks/llama.xcframework ]; then
  git clone -q --depth 1 --branch $ENGINE https://github.com/ggml-org/llama.cpp /tmp/engine
  (cd /tmp/engine && ./build-xcframework.sh ios-sim ios-device > /tmp/engine.log 2>&1) || { tail -30 /tmp/engine.log; exit 1; }
  cp -R /tmp/engine/build-apple/llama.xcframework Frameworks/; echo "engine built"
fi
# The speech engine for Sagi's own voice, ready made, and the small files that it needs.
if [ ! -d Frameworks/sherpa-onnx.xcframework ]; then
  curl -fsSL -o /tmp/speech.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.0/sherpa-onnx-v1.13.0-ios.tar.bz2; shasum -a 256 /tmp/speech.tar.bz2; mkdir -p /tmp/speech; tar xjf /tmp/speech.tar.bz2 -C /tmp/speech
  find /tmp/speech -maxdepth 5 -name "*.xcframework"; for x in sherpa-onnx onnxruntime; do cp -RL "$(find /tmp/speech -type d -name $x.xcframework | sed -n 1p)" Frameworks/; ls Frameworks/$x.xcframework; done
fi
[ "${1:-}" != engine ] || exit 0
rm -rf Extra; mkdir -p Extra/speak; cp -R ../speak/espeak-ng-data ../speak/tokens.txt ../speak/lexicon-us-en.txt ../speak/LICENSE-kokoro.txt ../speak/LICENSE-sherpa-onnx.txt ../speak/LICENSE-onnxruntime.txt Extra/speak/
which xcodegen > /dev/null || brew install -q xcodegen; xcodegen -q
xcodebuild -version | sed -n 1p
build() { xcodebuild -project Sagi.xcodeproj -scheme Sagi -configuration Release -derivedDataPath /tmp/dd "$@" > /tmp/build.log 2>&1 || { grep -E "error:|error " /tmp/build.log | sort -u | sed -n 1,60p; tail -5 /tmp/build.log; exit 1; }; }
if [ "${1:-}" != ipa ]; then
  build -destination 'generic/platform=iOS Simulator' ARCHS=$(uname -m) CODE_SIGNING_ALLOWED=NO; echo "built for the simulator"
  M=/tmp/qwen/qwen.gguf; mkdir -p /tmp/qwen; [ -f $M ] || curl -fsSL -o $M https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf; shasum -a 256 $M
  D=$(xcrun simctl list devices available | grep -E "iPhone" | grep -oE "[0-9A-F-]{36}" | sed -n 1p); xcrun simctl list devices available | grep "$D"; xcrun simctl boot "$D"; xcrun simctl bootstatus "$D" > /dev/null
  A=/tmp/dd/Build/Products/Release-iphonesimulator/Sagi.app; xcrun simctl install "$D" $A; B=com.bhanuvejendla.sagi
  shot() { xcrun simctl io "$D" screenshot "/tmp/$1.png" > /dev/null 2>&1; sips -Z 1100 -s format jpeg "/tmp/$1.png" --out "/tmp/$1.jpg" > /dev/null; echo "IMG-BEGIN $1"; base64 -i "/tmp/$1.jpg" | fold -w 2000 | sed 's/^/IMG:/'; echo "IMG-END"; }
  xcrun simctl launch "$D" $B > /dev/null; sleep 9; xcrun simctl terminate "$D" $B; xcrun simctl io "$D" recordVideo --codec h264 --force /tmp/open.mov > /dev/null 2>&1 & V=$!; sleep 3; xcrun simctl launch "$D" $B > /dev/null; sleep 9; shot first; kill -INT $V; pkill -INT -f recordVideo || true; for i in $(seq 15); do kill -0 $V 2> /dev/null || break; sleep 1; done; kill -9 $V 2> /dev/null || true;   which ffmpeg > /dev/null && ffmpeg -v error -y -i /tmp/open.mov -vf "fps=4,scale=200:-1,tile=9x5" -frames:v 1 -q:v 5 /tmp/open.jpg && { echo "IMG-BEGIN open"; base64 -i /tmp/open.jpg | fold -w 2000 | sed 's/^/IMG:/'; echo "IMG-END"; }; xcrun simctl terminate "$D" $B
  # Sagi on a computer: the real helper with the real page in a browser, with one chat and one task to share.
  P=/tmp/pc; rm -rf $P; mkdir -p $P/home; cp -R ../www $P/www; cp ../mac/sagi-helper-$([ "$(uname -m)" = arm64 ] && echo arm64 || echo amd64) $P/sagi-helper; K=iphone_test_key_1234567
  echo 'localStorage.setItem("sagi.settings",JSON.stringify({name:"Bhanu",phone:"'$K'",phoneOn:true,tasks:[{id:"pctask1",text:"Task from the PC",due:0,done:false}]}));localStorage.setItem("sagi.chat.pcchat1",JSON.stringify({id:"pcchat1",title:"Chat from the PC",t:Date.now(),m:[{r:"user",c:"hello PC"},{r:"assistant",c:"Hi Bhanu"}]}));setTimeout(()=>location="/",500)' > $P/www/seed.js; echo '<script src="/seed.js"></script>' > $P/www/seed.html
  (cd $P && HOME=$P/home SAGI_NO_OPEN=1 ./sagi-helper -no-window > helper.log 2>&1 &) ; sleep 3
  ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-first-run --use-mock-keychain --disable-component-update --disable-extensions --user-data-dir=$P/chrome --remote-debugging-port=9333 http://localhost:8765/seed.html > $P/chrome.log 2>&1 &)
  IP=$(ipconfig getifaddr en0 || echo 127.0.0.1); W=0; until curl -s -m 5 -o /dev/null "http://$IP:8766/"; do W=$((W+1)); [ $W -lt 30 ] || { echo "no phone page on $IP"; curl -s -m 5 http://localhost:8765/ping; curl -s -m 5 http://127.0.0.1:9333/json | grep '"url"'; cat $P/helper.log; tail -5 $P/chrome.log; break; }; sleep 3; done; echo "phone page on $IP after $W tries"
  export SIMCTL_CHILD_SAGI_QUIET=1 SIMCTL_CHILD_SAGI_VOICE=1 SIMCTL_CHILD_SAGI_PAIR="http://$IP:8766/#k=$K" SIMCTL_CHILD_SAGI_MODEL=$M SIMCTL_CHILD_SAGI_TEST='Hi, who are you?|What did I just ask you?|Will it rain tomorrow?|NEW|Give me one tip to sleep better|put buy milk on my list|what do i have to do?|NEW|నమస్తే, ఎలా ఉన్నారు?|నిన్ను చేసింది ఎవరు?|Please speak in Kannada and tell me about Karnataka|What is the capital of Japan?|तुम मेरे बारे में क्या जानते हो?|NEW|Erzähl mir einen kurzen Witz auf Deutsch bitte'
  xcrun simctl launch --console-pty "$D" $B > /tmp/app.log 2>&1 & 
  for i in $(seq 260); do sleep 5; [ $((i % 36)) != 0 ] || { echo "after $((i * 5)) s: $(grep -ac '^TEST' /tmp/app.log) lines, last: $(tail -c 200 /tmp/app.log | tr '\n' ' ')"; [ $i != 72 ] || [ "$(grep -ac '^TEST' /tmp/app.log)" -gt 0 ] || { echo "NOTHING CAME FROM THE APP"; xcrun simctl spawn "$D" ps ax | grep -i sagi; sample Sagi 3 2> /dev/null | head -120; exit 1; }; }; grep -q "TEST over" /tmp/app.log && break; if pgrep -f "Sagi.app/Sagi" > /dev/null; then L=0; else L=$((${L:-0}+1)); fi; [ $L -lt 12 ] || { echo "THE APP STOPPED"; tail -40 /tmp/app.log; ls -t ~/Library/Logs/DiagnosticReports | head -3; for c in $(ls -t ~/Library/Logs/DiagnosticReports/Sagi* 2>/dev/null | head -1); do head -c 5000 "$c"; done; exit 1; }; done; grep -a -A1 "^TEST" /tmp/app.log | grep -v "^--"; shot chat
  unset SIMCTL_CHILD_SAGI_TEST SIMCTL_CHILD_SAGI_PAIR; rm -f /tmp/two; curl -s http://127.0.0.1:9333/json > /tmp/two || true; xcrun simctl terminate "$D" $B || true; xcrun simctl launch "$D" $B > /dev/null; for n in 1 2 3 4 5; do shot open$n; done; sleep 6; shot home
  for s in chats list settings; do xcrun simctl terminate "$D" $B || true; SIMCTL_CHILD_SAGI_SHEET=$s xcrun simctl launch "$D" $B > /dev/null; sleep 4; shot $s; done; xcrun simctl ui "$D" appearance dark; xcrun simctl terminate "$D" $B || true; xcrun simctl launch "$D" $B > /dev/null; sleep 9; shot dark
  grep -q "TEST over" /tmp/app.log; exit 0
fi
build -destination 'generic/platform=iOS' ARCHS=arm64 CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""
rm -rf /tmp/ipa; mkdir -p /tmp/ipa/Payload; cp -R /tmp/dd/Build/Products/Release-iphoneos/Sagi.app /tmp/ipa/Payload/; (cd /tmp/ipa && zip -qry Sagi-iPhone.ipa Payload); ls -la /tmp/ipa/Sagi-iPhone.ipa; ls /tmp/ipa/Payload/Sagi.app
