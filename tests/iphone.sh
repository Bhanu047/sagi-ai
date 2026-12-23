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
[ "${1:-}" != engine ] || exit 0
which xcodegen > /dev/null || brew install -q xcodegen; xcodegen -q
xcodebuild -version | sed -n 1p
build() { xcodebuild -project Sagi.xcodeproj -scheme Sagi -configuration Release -derivedDataPath /tmp/dd "$@" > /tmp/build.log 2>&1 || { grep -E "error:|error " /tmp/build.log | sort -u | sed -n 1,60p; tail -5 /tmp/build.log; exit 1; }; }
if [ "${1:-}" != ipa ]; then
  build -destination 'generic/platform=iOS Simulator' ARCHS=$(uname -m) CODE_SIGNING_ALLOWED=NO; echo "built for the simulator"
  M=/tmp/qwen/qwen.gguf; mkdir -p /tmp/qwen; [ -f $M ] || curl -fsSL -o $M https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf; shasum -a 256 $M
  D=$(xcrun simctl list devices available | grep -E "iPhone" | grep -oE "[0-9A-F-]{36}" | sed -n 1p); xcrun simctl list devices available | grep "$D"; xcrun simctl boot "$D"; xcrun simctl bootstatus "$D" > /dev/null
  A=/tmp/dd/Build/Products/Release-iphonesimulator/Sagi.app; xcrun simctl install "$D" $A; B=com.bhanuvejendla.sagi
  shot() { xcrun simctl io "$D" screenshot "/tmp/$1.png" > /dev/null 2>&1; sips -Z 1100 -s format jpeg "/tmp/$1.png" --out "/tmp/$1.jpg" > /dev/null; echo "IMG-BEGIN $1"; base64 -i "/tmp/$1.jpg" | fold -w 2000 | sed 's/^/IMG:/'; echo "IMG-END"; }
  xcrun simctl launch "$D" $B > /dev/null; sleep 5; shot first; xcrun simctl terminate "$D" $B
  # Sagi on a computer: the real helper with the real page in a browser, with one chat and one task to share.
  P=/tmp/pc; rm -rf $P; mkdir -p $P/home; cp -R ../www $P/www; cp ../mac/sagi-helper-$([ "$(uname -m)" = arm64 ] && echo arm64 || echo amd64) $P/sagi-helper; K=iphone_test_key_1234567
  echo '<script>localStorage.setItem("sagi.settings",JSON.stringify({name:"Bhanu",phone:"'$K'",phoneOn:true,tasks:[{id:"pctask1",text:"Task from the PC",due:0,done:false}]}));localStorage.setItem("sagi.chat.pcchat1",JSON.stringify({id:"pcchat1",title:"Chat from the PC",t:Date.now(),m:[{r:"user",c:"hello PC"},{r:"assistant",c:"Hi Bhanu"}]}));setTimeout(()=>location="/",500)</script>' > $P/www/seed.html
  (cd $P && HOME=$P/home SAGI_NO_OPEN=1 ./sagi-helper -no-window > helper.log 2>&1 &) ; sleep 3
  ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-first-run --user-data-dir=$P/chrome --remote-debugging-port=9333 http://localhost:8765/seed.html > $P/chrome.log 2>&1 &) ; sleep 12
  IP=$(ipconfig getifaddr en0 || echo 127.0.0.1); curl -s -m 5 -o /dev/null -w "phone page on $IP: %{http_code}\n" "http://$IP:8766/" || cat $P/helper.log
  export SIMCTL_CHILD_SAGI_QUIET=1 SIMCTL_CHILD_SAGI_PAIR="http://$IP:8766/#k=$K" SIMCTL_CHILD_SAGI_MODEL=$M SIMCTL_CHILD_SAGI_TEST='Hi, who are you?|Remind me in 20 minutes to check the oven|put buy milk on my list|tomorrow at 9 am i have to call the bank, remind me|what do i have to do?|please make sure i do not forget the dentist on monday at 3 pm|NEW|What is the latest news about India?|NEW|నాకు ఒక చిన్న కథ చెప్పు'
  xcrun simctl launch --console-pty "$D" $B > /tmp/app.log 2>&1 & 
  for i in $(seq 400); do sleep 5; grep -q "TEST over" /tmp/app.log && break; pgrep -f "Sagi.app/Sagi" > /dev/null || { echo "THE APP STOPPED"; tail -20 /tmp/app.log; exit 1; }; done; grep -a -A1 "^TEST" /tmp/app.log | grep -v "^--"; shot chat
  unset SIMCTL_CHILD_SAGI_TEST SIMCTL_CHILD_SAGI_PAIR; rm -f /tmp/two; curl -s http://127.0.0.1:9333/json > /tmp/two || true; xcrun simctl terminate "$D" $B || true; xcrun simctl launch "$D" $B > /dev/null; sleep 4; shot home
  for s in chats list settings; do xcrun simctl terminate "$D" $B || true; SIMCTL_CHILD_SAGI_SHEET=$s xcrun simctl launch "$D" $B > /dev/null; sleep 4; shot $s; done
  grep -q "TEST over" /tmp/app.log; exit 0
fi
build -destination 'generic/platform=iOS' ARCHS=arm64 CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""
rm -rf /tmp/ipa; mkdir -p /tmp/ipa/Payload; cp -R /tmp/dd/Build/Products/Release-iphoneos/Sagi.app /tmp/ipa/Payload/; (cd /tmp/ipa && zip -qry Sagi-iPhone.ipa Payload); ls -la /tmp/ipa/Sagi-iPhone.ipa; ls /tmp/ipa/Payload/Sagi.app
