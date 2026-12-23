#!/bin/bash
# Talks to a running Sagi helper and checks speech, safety and settings. Used by the installer tests.
set -euo pipefail
B=http://localhost:8765; O="Origin: $B"; HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$(mktemp -d)"
for _ in $(seq 60); do curl -fsS -m 2 "$B/ping" >/dev/null 2>&1 && break; sleep 1; done
want() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: wanted '$2', got '$3'"; exit 1; fi; }
code() { curl -s -o /dev/null -w '%{http_code}' -m 60 "$@"; }
want "helper answers" sagi-ok "$(curl -fsS "$B/ping")"
want "page loads" 200 "$(code "$B/")"
want "listening files" ready "$(curl -fsS "$B/voice")"
want "speaking files" ready "$(curl -fsS "$B/speak")"
for i in 1 2 3; do
  curl -sS -m 120 -H "$O" --data-binary "@$HERE/question.wav" -o "$OUT/t.txt" -w '%{http_code} %{time_total}' "$B/stt?lang=en" > "$OUT/w.txt"
  echo "     listen $i: $(cat "$OUT/w.txt") $(cat "$OUT/t.txt")"
  grep -qi "what should i cook for dinner tonight" "$OUT/t.txt" || { echo "FAIL listening"; exit 1; }
done
curl -sS -m 120 -H "$O" -d "Hello, I am Sah-ghee. Shall we plan tomorrow?" -o "$OUT/o.wav" -w '     speak: %{http_code} %{time_total}s %{size_download} bytes\n' "$B/tts?sid=2&speed=90"
want "sound file" RIFF "$(head -c 4 "$OUT/o.wav")"
[ "$(wc -c < "$OUT/o.wav")" -gt 80000 ] || { head -c 300 "$OUT/o.wav"; echo "FAIL speaking"; exit 1; }
want "another website is refused" 403 "$(code -H 'Origin: http://evil.example' -d hi "$B/tts")"
GOT="$(code --path-as-is "$B/%2e%2e/reminders.json")"
[ "$GOT" = 403 ] && GOT=404 # Windows itself refuses these addresses
want "files outside the app are refused" 404 "$GOT"
want "start at login, on" ok "$(curl -fsS -H "$O" -d on "$B/startup")"
want "start at login, saved" on "$(curl -fsS "$B/startup")"
want "start at login, off" ok "$(curl -fsS -H "$O" -d off "$B/startup")"
want "start at login, removed" off "$(curl -fsS "$B/startup")"
printf '[{"id":"a1","text":"Tea & rest","due":%s000}]' "$(( $(date +%s) + 4 ))" > "$OUT/r.json"
want "reminder saved" ok "$(curl -fsS -H "$O" --data-binary "@$OUT/r.json" "$B/reminders")"
sleep 9
echo "All helper checks passed."
