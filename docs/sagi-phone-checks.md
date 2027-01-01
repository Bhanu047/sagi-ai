# Checks for the sagi-phone working agent

Use this list in the `Bhanu047/sagi-phone` repository. The desktop audit (`docs/audit.md`) could not read that repository. Please ask the `sagi-phone` agent to check each item, answer PASS or FAIL with `file:line`, and fix or propose a fix for each FAIL.

## What changed on the desktop side (your app must stay compatible)

- The phone link protocol is unchanged: same `X-Sagi-Key`, same endpoints, 5 wrong keys per minute lockout. Do not change the key or endpoint format on the phone alone.
- New desktop behavior when Sagi answers a phone request:
  - Sending, deleting, trashing, moving or writing a file, and typing/clicking with `control_pc` now always ask with a Yes card on the computer. The phone shows "Please press Yes on your computer".
  - Other risky actions can still show a Yes card on the phone.
  - Reading tools still run without a card.
  The phone app must not offer its own Yes button for computer-card actions and must handle the "press Yes on your computer" message.
- Desktop phone text cap is 32,000 characters on macOS, Linux and Windows now. Check that the phone does not send more and truncates safely.
- Sagi Link tokens expire after 30 days (sliding while used). `/pair` allows at most 3 pending requests and only from the local Sagi page. If the phone app uses Sagi Link tokens, add a re-pair/renew flow.
- Desktop Sync file protocol changed (revision check). This is internal to desktop helpers; the phone sync channel (chats/tasks/reminders) is unchanged. Verify the phone does not write old tracker fields over newer ones.

## 1. Pairing and host checks

- [ ] QR parser and manual entry accept only a full private IPv4 (10.x, 172.16-31.x, 192.168.x) or Tailscale 100.64-127.x host or a valid local name. Test `192.168.1.5.attacker.com` and `10.0.0.1.example.com`.
- [ ] Key format is checked exactly (`^[A-Za-z0-9_-]{20,40}$` for desktop keys). Short keys and keys with extra symbols are rejected.
- [ ] Pairing URL is built from the scanned host only. No open redirect, custom scheme handler, or WebView navigation to another host.
- [ ] The phone refuses to send the key to any host that does not match the pairing host.

## 2. Auth, transport and network

- [ ] Where is the pairing key stored? Use Android Keystore / iOS Keychain, not plain SharedPreferences/UserDefaults/JSON.
- [ ] Is the key sent over cleartext HTTP on the home Wi-Fi only? Check `usesCleartextTraffic`, network security config, and any external URLs. No key in query strings, logs or crash reports.
- [ ] Check `android:exported` on all activities, services and receivers. Check `android:allowBackup`, FileProvider paths, deep links and custom intent filters.
- [ ] If the app has a WebView or JS bridge: list every exposed method. Limit HTTP requests to the paired private host and expected paths; block arbitrary URLs, `file://`, `content://`, and JS injecting into local pages.
- [ ] iOS: check ATS exceptions, URL schemes, Keychain access groups, host validation in every fetch.

## 3. Approval flow and tool safety

- [ ] Phone-side Yes cards exist only for actions the desktop still marks `auto-ask` (safe or simple actions).
- [ ] Dangerous actions (send email, delete, move, write, typing/clicking) are handled only by "press Yes on the computer" and have no phone Yes button.
- [ ] A phone request cannot approve something by pressing an in-app button labeled Yes for a computer-card action, or by replaying an old approval ID.
- [ ] If the phone runs its own AI or agents: tools are read-only or ask the owner; text from files, email and web pages is labeled as information; password/card-like memory is refused; no auto-send/delete.
- [ ] Generated actions cannot call banking, payments or password managers.

## 4. Data, privacy and sync

- [ ] Search the repo for secrets/tokens/API keys written to backups, logs, analytics, or sync payloads. Mask or strip them.
- [ ] Chat/task/reminder merge handles the same ID twice safely, keeps newer edits, and does not resurrect deleted items.
- [ ] If the phone sends tracker/sleep/ring data, include a per-day timestamp and merge by newer time.
- [ ] Check system prompts for hard-coded personal facts of the author or other users (the desktop had this defect and fixed it).
- [ ] Model/voice downloads: HTTPS only, checksum or signature verified, fixed URL, no writing executable model data as JS/HTML.

## 5. Updates, releases and CI

- [ ] Update check/download uses HTTPS and a pinned release source. If a checksum comes from the same server, note it as a limit; do not claim it is signed.
- [ ] Signing keys do not appear in `pull_request` jobs or PR-triggered workflows. Signing/release only on main/tags or a protected Environment.
- [ ] Workflows use least privilege (`contents: read` for test jobs) and pinned setup actions where practical.
- [ ] APK/AAB release is signed with a real version code, not a debug key or versionCode 1.
- [ ] Android/iOS builds and tests run on pull requests and main, at least for unit tests and manifest checks.

## 6. Tests to add if missing

- [ ] Pairing host/key tests (lookalike host, short key, wrong scheme).
- [ ] Auth tests: wrong key, rate limit, missing Host/Origin, text over 32,000.
- [ ] Approval tests: dangerous action never shows a phone Yes; computer-card message handled.
- [ ] Sync merge tests: newer chat/task wins, deleted item stays deleted, no secret fields sync.
- [ ] Prompt-injection/tool-safety tests for on-device AI (if present).

## Report format to send back

For each item: PASS or FAIL, `file:line`, and one sentence of evidence. For each FAIL, say what you changed or what decision you need from the owner. Also list what you could not test (native build, real device, etc.).
