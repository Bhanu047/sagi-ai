# Sagi engineering audit

Date: January 1, 2027
Repository: `Bhanu047/sagi-ai` (this workspace and branch, including the uncommitted work)
Type: read-only engineering audit and improvement plan. No app code was changed.

## Scope and method

What I did:
- Read the source of the web app (`www/`), the Go helper (`helper/`), the Windows helper and scripts (`act/`, `start.ps1`, `install*.ps1`, `setup/`), the installers, the iPhone app (`ios/`), the Android app (`android/`), the glasses page (`glasses/`), the tests (`tests/`), and the CI workflows (`.github/workflows/`).
- Ran `node --test` in the root: 161 tests pass, 0 fail.
- Ran `go vet ./...` and `go test -count=1 ./...` in `helper/`: clean and pass.
- Verified the highest-impact claims directly in the source. Each finding below cites `file:line`.

What I did not do:
- I did not audit **sagi-phone**. It is a separate repository and is not in this workspace.
- I did not run the desktop app, the Windows helper, the iPhone app, the Android app, or the glasses page. Native and UI behavior is judged from source and CI configuration only.
- I did not test with a real Even R1 export.
- I did not check every one of the 50 scripts in `www/` line by line. Large voice, language and regex tables were skimmed.

## Verdict

The reviewer's view is fair. Sagi is a feature-rich early product with real engineering in it, and it is not yet ready for a broad "install and trust it every day" audience. The main gaps are not missing features. They are:

1. **Data durability.** Backup and Sync do not preserve or merge all tracker data, including the new Even R1 ring days.
2. **Trust boundaries on the LAN.** The phone link and connector proxy have gaps that let a request cross a boundary it should not cross.
3. **Unverified safety claims.** App lock, "sending and deleting always ask on the computer", and "never types in a password manager" are each broken in at least one path.
4. **Untested surfaces.** The phone server, Windows helper, and iOS pairing have no automated tests for their security logic.
5. **Product packaging.** The system prompt hard-codes the author's personal facts for every installation, and Windows is missing part of the advertised ecosystem.

Strengths worth keeping:
- Path safety in both helpers is taken seriously: protected folders, symlink resolution, Trash/Recycle Bin only, no delete of main folders.
- The Yes-card model rejects synthetic clicks and accepts typed or spoken answers.
- Remote engines require `https`; connector URLs and skill hosts are validated; connector secrets are stripped from Sync.
- Sync crypto layout is sound: AES-256-GCM, fresh salt and IV per save, passphrase not stored.
- Phone and web-page servers check Host and Origin, use private/Tailscale address rules, and limit bodies.
- Update downloads on desktop check SHA-256.
- The Node suite is good on parsing, heuristics, merge purity and tool safety.

## Architecture map

| Layer | Main files | Role | Trust boundary |
|---|---|---|---|
| Web UI | `www/index.html`, `www/app.js`, `www/act.js`, `www/core.js`, ~50 other scripts | Chat, tools, trackers, settings, UI | Page runs on `http://localhost:8765`; only the Sagi page origin may call `/act` |
| Desktop helper (Go) | `helper/main.go`, `act.go`, `control.go`, `phone.go`, `ecosystem.go`, `mcp.go`, `mail.go`, `speech.go`, `update.go` | Files, apps, email, phone bridge, Link API, Sync file, MCP, speech | Local HTTP on `localhost:8765`; phone on LAN/Tailscale; Link API for paired apps |
| Desktop helper (Windows) | `start.ps1`, `act/Act.cs`, `Control.cs`, `Pilot.cs`, `Phone.cs`, `speak/Speak.cs` | Same role as Go helper, different language | Same as Go helper, but with a different feature set |
| Ecosystem modules | `www/sync.js`, `connectors.js`, `skills.js`, `automate.js`, `projects.js`, `ecosystem.js`, `sagi-sdk.js` | Sync, MCP connectors, skills, rules, Link client | Uses helper ops; Link tokens and connector secrets live in `set` or `link.json` |
| Life and health | `www/track.js`, `ring.js`, `backup.js` | Sleep, gym, meals, water, mood, Even R1 import | Data in `set.track`; ring prefs in `set.ring` |
| Mobile and glasses | `ios/Sagi/*.swift`, `android/...`, `glasses/main.js`, `www/phone.html` | On-device AI, phone link, glasses display | Phone link key over LAN HTTP; on-device model |
| Automation and CI | `tests/*`, `.github/workflows/*` | Node and Go tests, builds, releases | GitHub Actions; signing secrets |

Key structural facts:
- About 22,000 lines of app code. 50 script tags load in a fixed order and depend on globals (`Act`, `Core`, `Track`, `Ring`, `Sync`, ...).
- Three separate code paths edit the same personal data: Backup (`www/app.js`), Sync (`www/sync.js`), and phone sync (`www/phone.js` for chats and tasks). They disagree already.
- The Go and C# helpers implement overlapping jobs (files, email, phone, calendar, home, speech, updates) with no shared contract and no cross-check test. Windows lacks the whole ecosystem helper surface.
- `www/app.js` mixes the system prompt, model stream loop, chat storage, backup/restore and UI wiring in one file.

## Findings by severity

All findings below were confirmed by reading the cited source unless marked "from source read" (not reproduced by running the native client).

### Critical

**C1. Backup export includes connector secrets.**
`www/app.js:216` copies all of `set` and removes only `me`, `home`, `phone`, `lock` and engine keys. Connector `headers` and `env` live on the connector objects in `set.connectors` (`www/connectors.js:94,98`), and Sync explicitly strips them (`www/sync.js:19-22`). Backup files can therefore contain API keys. The same JSON is posted to the helper for automatic backups.
Fix: strip `headers` and `env` in `backupText()` with the same `cleanConnector` logic as Sync. Add a test that a backup never contains those fields.

**C2. Backup restore loses trackers, ring days, projects, routines, rules and skills, and can fail silently.**
`www/app.js:222-224` restores chats, name, custom, notes, tasks, bills, town, apps and daily jobs only. It does not restore `track` (sleep, ring, gym, meals, water, goals), projects, routines, skills, automations, connectors or `call` settings. Chats are written one by one; if `saveChat` fails, the function returns with no message. `saveSet()` is unchecked, yet "Backup restored" is shown.
Fix: validate the whole file first. Restore every synced field with one shared merge module. Report success only when both chats and settings were saved.

**C3. The phone can approve sending email and deleting email without a computer-side Yes.**
`www/phone.js:70` says sending and deleting open the card on the computer. In `www/act.js:357-362`, `Core.safety.toolMode` returns `auto-ask` for a non-web, non-safe tool when the request is remote. The code then calls `x.here` (computer card) only when `choice` is true; with one email account, `choice` is false, so it calls `x.ask` (phone-side Yes). `send_email` (`www/act.js:217-242`), `delete_email` (`www/act.js:249-253`) and file move (`www/act.js:176-184`) have no `safe` or `quiet` flag. A caller on the phone can therefore approve them on the phone itself.
Fix: pass the tool name and a risk class into `toolMode`. Force `here` or `blocked` for send, delete, trash, move, write and type. Add tests for remote calls to those tools.

**C4. Sync never updates an existing tracker day.**
`www/sync.js:115` copies a remote day only when `!(day in A[k])`. Local always wins for every existing date in `sleep`, `reflect`, `gym`, `meals`, `water`, `ring` and routine logs. A newer Even R1 export or tracker edit made on computer B never reaches computer A. `tests/sync.test.mjs:96-100` encodes this behavior. Ring and sleep entries carry no per-day `updatedAt`, so the merge cannot compare.
Fix: store `updatedAt` per tracker day (ring `keep()`, sleep, meals, etc.). Merge per day by newest; use field-level merge for mixed records. Add a two-way merge test for an existing day.

**C5. Sync can silently overwrite a newer remote file.**
`www/sync.js:298-311` reads the remote file, merges, then writes unconditionally. Two computers that sync at the same time lose one side's changes from the remote file until that computer syncs again. There is no revision or hash check.
Fix: have `sync_read` return a hash/revision and `sync_write` reject if the file changed. Retry once with a fresh read and merge.

**C6. Pilot key actions bypass the owner-YES gate, and the password-manager deny list differs from the claim.**
`act/Pilot.cs:184` returns `Press(text)` for `kind == "key"` before any `yes` or risky check. Pressing Enter on a confirmation dialog or pasting into a form never reaches `NEEDS_YES`. `Risky` is checked against the control name only (`act/Pilot.cs:179,190`), not the dialog title or application. Separately, `act/Act.cs:347,404` (typing and clicking) and `act/Control.cs` block the smaller `Shells` set; `act/Pilot.cs:44` blocks more password managers and shells. The documented sentence "Sagi never types in a password manager" is therefore false for some managers.
Fix: put key/paste through the same YES check when the target dialog is risky; include window title and app name in `Risky`; use one shared deny-list in both files. Add tests.

**C7. iPhone pairing accepts a look-alike host.**
`ios/Sagi/Link.swift:15` checks the QR host with a start-anchored regex and no end anchor. A host such as `192.168.1.5.attacker.com` passes, and the key, chats and sync payload go there. The key is only checked for fragment length (`>= 18`), not for the allowed character set and length. The key is also saved in plain app JSON (`ios/Sagi/Store.swift:9,21`), while `SECURITY.md` points to Keychain/secret storage.
Fix: full-match private IPv4 or Tailscale IP and validate the key with `^[A-Za-z0-9_-]{20,40}$`. Move the key to Keychain. Add Swift tests or a check script.

**C8. Signing and notary secrets are exposed to same-repository pull requests.**
`.github/workflows/tests.yml:6` runs on `pull_request`. The Mac and Windows jobs pass signing secrets into `env` (`.github/workflows/tests.yml:64-68,148-149`). Forked PRs do not receive secrets, but a branch or PR made by a collaborator in the same repository does; that code can print them.
Fix: run signing only in a release job gated to `push` on `main` or an Environment with required approval. Never pass signing secrets to PR jobs.

**C9. Connector proxy follows redirects with secrets, and can be sent to localhost.**
`helper/ecosystem.go:281-297` allows any `https` redirect target and `http` on localhost/`.local`. Go keeps custom headers (such as `X-API-Key`) across redirects. A malicious or compromised MCP server can redirect a tool call to another host and receive the connector secrets, or pivot to a local service. Browser connectors with CORS use the same proxy.
Fix: refuse cross-origin redirects, or strip all custom headers and require host and port equality. Never allow a redirect to a loopback/private address. Add an `httptest` case.

**C10. Every installation gets the author's personal facts in its system prompt.**
`www/app.js:100` hard-codes "Facts about Bhanu Vejendla..." (job history, employers, education, project list) inside the prompt for all users. Any user of Sagi gets an assistant that claims these are facts about them, and the prompt is a single multi-thousand-character literal that cannot be tested.
Fix: move the prompt to a versioned template. Move owner facts to an optional owner profile, empty by default, or to memory notes.

### High

**H1. App lock does not stop background content.**
`www/lock.js:3` says nothing of the owner is seen or heard while locked. `www/app.js:137` blocks user sends, and `aloud` is muted for background jobs, but:
- `www/morning.js:36-42` saves a private summary chat, shows a notification and can call `say(t)` when `#box` holds text, all while locked.
- `www/daily.js:30-36` runs, saves a chat, and shows a toast and desktop notification with the job text.
- `www/alert.js:34` sends notification, toast and voice regardless of lock.
Fix: one `Lock.on()` guard used by every background entry point: skip speech, notifications and content toasts; save the chat only after unlock. Add tests.

**H2. Automation error consumes the scheduled run.**
`www/automate.js:155-165` writes `lastDay`/`lastAt`/`lastStart` before running. The catch block (`www/automate.js:192-200`) does not restore them. If the model is down at 08:00, that run is skipped until tomorrow.
Fix: keep the old marker and restore it on failure, or retry with backoff like `Daily.tick`. Add a test for a failed run.

**H3. Disabled prompt skills still run.**
`www/skills.js:181-191` (`promptFor`) does not check `s.off`. `registerAll` skips disabled web skills (`www/skills.js:282`), but the panel "Use" action and an automation with `action: 'skill'` (`www/automate.js:171-172`) still run a disabled prompt skill.
Fix: reject disabled skills in `promptFor` and disable or hide the Use button. Test through the panel path and the automation path.

**H4. `ecoFetch` lacks the private-address guard used by page reading, and the browser skill fallback does not check redirects.**
`helper/ecosystem.go:201-205` calls the network without the dial-time check in `helper/page.go:25-39`. A host that resolves to loopback or LAN can be reached (DNS rebind or local DNS). The browser fallback in `www/skills.js:270` follows redirects and never checks the final hostname; the helper path does check. 
Fix: share one dial-time guard and redirect policy for `page.go` and `ecosystem.go`; in the browser fallback, set `redirect: 'error'` or verify `new URL(r.url).hostname` against `opts.hosts`; add a timeout and body cap.

**H5. Phone link key is static and travels over plain HTTP; Windows listener has weaker guarantees.**
`www/phone.html:28` sends `X-Sagi-Key` on every request over HTTP on the home Wi-Fi. The key is 128-bit random and the checks are good (`helper/phone.go:149-157`: Host literal, Origin equality, constant-time compare, 5 wrong keys per minute, private/Tailscale only), but the key never expires until the owner turns the link off, and there is no per-device revoke. `wrongKeys` (`helper/phone.go:140-160`) never removes old IP entries. On Windows, `act/Phone.cs:46` binds with `ExclusiveAddressUse` not set, `act/Phone.cs:163-176` uses a manual compare loop, and the text cap is 16,000 vs 32,000 in Go.
Fix: exchange the QR key once for a short-lived per-device session token with idle expiry; add a device list and revoke button; sweep `wrongKeys`; set `ExclusiveAddressUse` on Windows; use a vetted constant-time compare; align limits.

**H6. Link API token handling is weak for a local privilege boundary.**
`helper/ecosystem.go:539` compares tokens with `==` (timing). Tokens do not expire and are stored in plain `link.json` (`helper/ecosystem.go:464-499,692-710`). Every authenticated request rewrites `link.json` to update `LastUsed`. `linkCORS` sends `Access-Control-Allow-Origin: *` on every response including `/pair` (`helper/ecosystem.go:567`), so any website can queue up to 10 pairing prompts, which blocks the owner's own pairing. `linkSaveLocked` ignores write errors, and a corrupt `link.json` silently drops all paired apps. `ecoRandHex` falls back to time-derived bytes (`helper/ecosystem.go:43-56`) and `ecoCode` ignores `rand.Read` errors.
Fix: constant-time compare, token expiry/rotation, debounce `LastUsed` writes, fail closed on random errors, restrict CORS for `/pair` to the Sagi page, surface load/save errors.

**H7. Windows is missing the advertised ecosystem surface.**
`README.md:40` advertises Sagi Link, MCP connectors, and Sync without a platform note. `docs/ecosystem.md:178` admits that the Windows helper (`start.ps1` / `act/Act.cs`) has no `/link/v1`, `fetch`, `mcp_http`, `sync_read`, `sync_write` or local MCP. `act/Act.cs:37-58` has none of these ops.
Fix: either implement the ops and Link route on Windows, or hide the features on Windows and state the limit in README. Add a CI check that compares the Go op list with the C# op list.

**H8. Windows helper is single-threaded, so a slow action freezes the app.**
`start.ps1:162-271` processes one request at a time. `/act?op=update` downloads a file inline (`start.ps1:133-138`), and `render`/`Imap` can block for many seconds. Static files, `/ping`, speech and reminders wait behind it. The outer `catch {}` at `start.ps1:271` drops errors without a response or log, and `/extra` has no body cap (`start.ps1:211-220`).
Fix: dispatch handlers on runspaces/tasks, add timeouts, cap all bodies, and return 500 with a local log line.

**H9. No prompt-injection tests, and the defense is mostly one prompt line.**
The prompt rule (`www/app.js:4`) and the `OUTSIDE` labels (`www/act.js:109,204,214`) are good, and generated pages run in a sandboxed iframe (`www/code.js:27`). But there is no test file with malicious email, web-page or file text that tries to trigger actions. A model can still follow injected text; the enforced safety layer is what must hold. The phone-approval bug (C3) shows the enforced layer has a hole.
Fix: add a test corpus (malicious email body, web page, document) that checks tool results are labeled and that changing tools still require the right approval path and are blocked for background sources. Combine with the `toolMode` fix.

**H10. Restore and storage failures are silent.**
`www/app.js:9,18` shows a toast when storage is full, but callers ignore the `false` return. In `restoreFromFile` (`www/app.js:222-224`) a failed `saveChat` returns silently and `saveSet()` result is ignored, then "Backup restored" is shown. Similar writes exist in trackers and Sync.
Fix: return booleans from `saveSet` and `saveChat`, check them at critical callers, and only claim success when the write succeeded.

### Medium

**M1. Local values always win for `name`, `town` and `custom` in Sync.**
`www/sync.js:155` uses `String(lv || rv || '')`; an edit on computer B never wins if local has any value. Fix: per-field `updatedAt` or pick from the envelope with newer `at`.

**M2. Sync folder check can follow a symlink out of home.**
`helper/ecosystem.go:321-345` checks only the text path. If `~/SagiSync` is a symlink to another directory, `sync_read`/`sync_write` follow it. Fix: resolve symlinks on the existing ancestor (reuse `realPath`) before the relative-path check; add a symlink test.

**M3. Link jobs can start during a meeting, recording or Talk.**
`www/ecosystem.js:103-112` skips only when a normal job exists; it does not check `conv`, `rec`, `pend`, `Meeting.on` or automation busy state (compare `www/automate.js:140-147`). Fix: reuse one busy check.

**M4. Remote update trust is same-origin only.**
Desktop installers and the Update button check SHA-256, but the expected hash comes from the same GitHub release (`helper/update.go:23-79`, `get.ps1:17-33`, `setup/Setup.cs:86-111`, `install.sh:22-38`, `install-linux.sh:25-45`). A compromised release or repository passes. The Linux installer also pipes `ollama.com/install.sh` to `sh` with no checksum (`install-linux.sh:101`). Fix: sign `SHA256SUMS.txt` with a key kept offline and verify the signature with a public key embedded in the helper; pin or verify the Ollama script on Linux; add a bad-signature test.

**M5. Installers are not atomic and have no rollback.**
`get.ps1:45` copies over the live install and still runs the new installer if one file fails; `install-linux.sh:67` deletes the old `www` before copying; `install.sh:42` overwrites in place. `Setup.cs:140` waits forever on a child and only checks that `version.txt` exists. Fix: stage into `Sagi.new`, swap by rename, keep `Sagi.old` for rollback, and fail closed when copy or version check fails.

**M6. Windows SSRF and browser-render gaps.**
`act/Act.cs:496-502` checks the resolved IP only when no system proxy is used. `render` (`act/Act.cs:514-524`) pins only the first host; subresources and redirects can reach private IPs. `CalGet` (`act/Act.cs:559-575`) follows redirects and checks only `https`, so an internal HTTPS URL can be read if it returns a calendar. The Go `render` (`helper/page.go:93-141`) has the same subresource gap. Fix: disable proxy or pin at socket level for `WebPage`; use a filtering proxy or request interception for `render`; restrict `CalGet` hosts and block private IPs.

**M7. Skill/browser fetch fallback has no redirect allowlist and no timeout.**
Covered in H4. Keep the fix in both `helper/ecosystem.go` and `www/skills.js`.

**M8. MCP session id is not cleared on reconnect.**
`www/connectors.js:262-263` only sets a session id when the new one is non-empty, so a reconnect without `Mcp-Session-Id` keeps sending the old one (`:221`). Fix: always set or delete.

**M9. PBKDF2 iteration count is low.**
`www/sync.js:5` uses 150,000. Decryption accepts up to 2,000,000, so raising the default to 600,000 needs no format change. Fix and test old files still open.

**M10. Android exported receiver and broad WebView bridge (old app).**
`android/app/src/main/AndroidManifest.xml:26` exports `.Bell`, so any app can post a reminder notification with arbitrary text (`Bell.java:16-19`). `Main.java:77,144` exposes a JS bridge that can POST to any private address and read/write local JSON. The baseline WebView settings are tight, but this is still a broad bridge. `docs/android.md` says Android moved to Sagi Phone, yet `android.yml` still builds and publishes the old app with `versionCode 1` (`android/app/build.gradle:11`). Fix: set `exported="false"` on `.Bell`; narrow the bridge; freeze or retire the old app; publish with a real version code.

**M11. iOS download and store errors can hang or lose data.**
`ios/Sagi/Download.swift:15-16` returns without clearing `busy` when `moveItem` fails; `Mouth.swift:20` has the same pattern. `Store.swift:21` swallows write errors, so a full disk loses data with no warning. Fix: reset state and show an error; check write results.

**M12. Duplicated and drifting mobile/glasses sources.**
There are three copies of the AI logic: `ios/Sagi/Agent.swift`, `android/app/src/main/assets/agent.js` (not regenerated by `android/make-assets.sh`), and `www`. `glasses/main.js` builds into `www/g2.js` by `glasses/build.sh`, but no CI job runs or verifies it. `glasses/main.js:5` takes the pairing key from the query string (`?k=`) instead of the fragment, so it can land in logs. Fix: delete dead generators, pick one generated-asset check in CI, use the fragment.

**M13. Duplication across the two helpers and the three merge paths.**
- C#/Go parity is by comment only; email, phone, page reading, calendar, smart home and updates are implemented twice. `tests/check-act.mjs` covers some Windows paths; there is no Go test for `phone.go`, `act.go` resolve/protected, `update.go` full flow, or `ecoFetch` dial-time guard.
- `mergeList` and `mergeRoutines` duplicate the same loop (`www/sync.js:65-107`); `clone/isObj/settings/persist/say/uid` are repeated in `sync.js`, `projects.js`, `automate.js`, `connectors.js`, `ecosystem.js`; `save` wrappers are repeated in `track.js`, `core.js`, `sync.js`, `engine.js`, `ring.js`.
- Dead code: `www/track.js:168,346` (`void re`, `void tt`); `tests/phone-logic.mjs` is not run by CI; `www/library.js` has no test file.
Fix: one shared JS utility for data/persistence, one tracker merge owner, and a shared op-contract test across Go and C#.

**M14. UI accessibility issues that are easy to fix.**
`www/phone.html:20,30` puts `aria-live="polite"` on the whole transcript and re-renders it on every stream update, so screen readers repeat the full chat. The chats overlay `#o` has no dialog semantics or focus move. Fix: remove live from `#m`, add one status live region, add `role="dialog"`/`aria-modal` and focus handling.

### Low

- `www/sync.js:303` and around `sync_write` have `try { ... } catch (e) { throw e; }`; remove.
- `www/automate.js:221` clears an interval with `clearTimeout`; use `clearInterval`.
- `helper/video.go:133-146` follows redirects anywhere after checking only the initial Wikimedia host; use a redirect-checked client with the home-IP guard.
- `helper/extra.go:189-260` uses `http.DefaultClient` with no timeout in a goroutine; a stalled server keeps `extraBusy` set forever.
- `act/Act.cs:782-783` writes `mail.json` non-atomically; use temp file + replace.
- `window/Sagi.swift:121-122` uses raw `suggestedFilename` for the save path; use `lastPathComponent`.
- `window/Sagi.cs:189` error text is not shown on startup failure; the user sees the splash forever.
- `www/pilot.js` and `act/Pilot.cs` step caps exist (60 steps); keep.
- Actions in workflows use moving major tags (`actions/checkout@v5`); pin by commit if supply-chain risk matters.
- `README.md:40` vs `docs/ecosystem.md:178` and `SECURITY.md` vs iOS/Android behavior need one clear platform table.

## What is already good (keep and test it)

- Go `act.go`: hidden/Library/Sagi-folder blocks, symlink resolution, protected checks after resolution, Trash only, `O_EXCL` writes.
- `page.go`: connect-time IP guard (`atHome`) and redirect cap for page reading.
- `phone.go`: Host must be an IP literal, Origin equals host, constant-time key compare, 5-wrong-codes lock, private/Tailscale only, server timeouts.
- Link: scoped tokens, job ownership check, pair GET protected by a long random ID, approval required, pair expiry.
- Sync crypto and local-secret stripping; connector validation (`__proto__` rejection, https-only except localhost, header rules).
- Yes cards reject synthetic clicks (`www/act.js:334`), accept typed/spoken answers, and prevent form submit.
- Memory refuses password/card-like text; lock uses PBKDF2 210k, constant-time compare and persistent backoff.
- Update downloads check SHA-256; Mac Ollama install checks Team ID; model/voice downloads are pinned by commit and SHA-256.
- Tests: 161 Node tests and the Go suite pass; sync merge is pure and tested; ring import is tolerant and bounded.

## File-by-file improvement plan

Priority: P0 = do first (data or access safety), P1 = next cycle, P2 = cleanup. Effort: S (< 1 day), M (1–3 days), L (> 3 days). "Test" is the check that proves the fix.

| File | Change | Priority | Effort | Test to add |
|---|---|---|---|---|
| `www/app.js` | Strip connector `headers`/`env` in `backupText`; make restore complete and use the shared merge; check `saveSet`/`saveChat` results; move the prompt and author facts out of `system()`; add `Lock.on()` check to background entry; split prompt, stream and IO into modules | P0 | M | Backup has no secrets; restore round-trip for chats, trackers, ring, projects, routines, skills, automations; prompt has no personal facts by default |
| `www/act.js` | Pass tool name/risk to `Core.safety.toolMode`; force computer card or block for send/delete/trash/move/write/type; add tests for remote calls | P0 | S | Phone/remote call to `send_email`, `delete_email`, `move_file` cannot approve on phone |
| `www/core.js` | Extend `toolMode` with risk classes; share the memory/safety helpers | P0 | S | `toolMode` table tests for every class |
| `www/lock.js` | Provide a single `backgroundAllowed()` / hide-content guard; test | P0 | S | Morning call, daily job, alert while locked produce no speech/notify/chat content |
| `www/morning.js`, `www/daily.js`, `www/alert.js`, `www/automate.js` | Check lock before speech, notification, toast and chat save; restore schedule marker on failed automation run; check skill `off` | P0 | S | Locked background test; failed automation run retries; disabled skill refused |
| `www/sync.js` | Add per-day `updatedAt` merge; fix name/town/custom conflict; add revision check for `sync_write`; raise PBKDF2 iterations; remove dead rethrow; share merge helpers | P0 | M | Existing tracker/ring day update from remote; concurrent sync retry; field conflict; old files still decrypt |
| `www/skills.js` | Reject `off` in `promptFor`; disable Use button; redirect/host check, timeout and body cap in browser fallback | P1 | S | Disabled skill via panel and automation; allowlist redirect blocked |
| `www/connectors.js` | Clear session id on reconnect; add redirect/header tests; reuse shared validation helpers | P1 | S | Reconnect without session id sends no stale header |
| `www/phone.js`, `www/phone.html` | Use computer card for dangerous tools (with act.js); session token flow; fix `aria-live` and overlay dialog semantics | P0/P1 | M | Phone approval test; a11y manual check |
| `www/track.js`, `www/ring.js` | Store `updatedAt` on each day in `keep()` and tracker writes; remove dead `void` lines; keep import tests | P0 | S | Newer ring export updates the same day through Sync |
| `www/backup.js` | Use the shared restore/merge path; report failures | P1 | S | Restore from automatic backup includes trackers |
| `www/ecosystem.js` | Skip Link poll while `conv`, `rec`, `Meeting.on`, `pend` or automation is busy | P1 | S | Poll deferral test |
| `www/index.html`, `www/phone.html` | Split 50-script load order where safe; accessibility fixes | P2 | M | Syntax test plus keyboard/focus check |
| `www/sagi-sdk.js`, `docs/ecosystem.md` | Document and test token expiry/revoke; one platform support table | P2 | S | SDK test for revoked/expired token |
| `helper/ecosystem.go` | Split into `link.go`, `fetch.go`, `syncfile.go`; constant-time token compare; token expiry; CORS for `/pair`; fail closed on random errors; refactor fetch/MCP redirect policy (no cross-host headers, no localhost redirects); dial-time `atHome` guard; symlink-safe folder; debounce `LastUsed`; surface load/save errors | P0/P1 | L | `httptest`: redirect header leak, localhost redirect, symlink escape, pair abuse, expired/revoked token, save failure |
| `helper/phone.go` | Per-device session tokens and idle expiry; sweep `wrongKeys`; expose revoke; keep host/origin/rate-limit tests | P1 | M | Go tests for key, rate limit, Origin/Host, expiry, `fromHome` |
| `helper/page.go`, `helper/video.go`, `helper/extra.go` | Subresource/redirect guard for `render`; safe redirect client for Wikimedia; timeouts and busy reset for downloads | P1 | M | Redirect and private-IP tests |
| `helper/update.go`, `get.ps1`, `setup/Setup.cs`, `install.sh`, `install-linux.sh` | Verify a signed checksum with an offline key; pin/verify Ollama on Linux; atomic stage/swap/rollback; stop on partial copy; fix wait timeout and version check | P1 | M | Bad signature rejected; interrupted copy leaves old install working |
| `act/Act.cs` | Share `Never` deny-list with Pilot; disable proxy / pin IP in `WebPage`; private-IP guard for `Render` and `CalGet`; atomic `mail.json`; add missing ecosystem ops or hide on Windows | P1 | L | Windows smoke tests for deny-list, SSRF targets, atomic mail write |
| `act/Pilot.cs` | Put `key`/paste through YES for risky dialogs; include window title/app in `Risky`; shared deny-list | P0 | M | Test pressing Enter/paste on a "Confirm payment?" window needs YES |
| `act/Phone.cs` | `ExclusiveAddressUse`; real constant-time compare; per-device sessions; align limits with Go | P1 | M | Parity tests against a shared phone fixture |
| `start.ps1`, `install.ps1` | Async handlers; body caps; 500 with log; no secrets in PR workflows (workflow file) | P1 | M | Request concurrency test; syntax/CI smoke |
| `.github/workflows/tests.yml` | Gate signing secrets to release/main only; add helper Go phone/ecosystem tests; add mobile jobs on `main`/PR | P0 | S | Workflow review; CI run |
| `.github/workflows/iphone.yml`, `android.yml` | Run on PR/main or a shared check; verify APK signature and version code; stop publishing old Android app | P1 | S | CI run |
| `ios/Sagi/Link.swift` | Full-match private IP/Tailscale host and key charset; move key to Keychain; tests | P0 | S | Unit test rejects `192.168.1.5.attacker.com` and short/bad keys |
| `ios/Sagi/Store.swift`, `Download.swift`, `Mouth.swift` | Keychain for `pcKey`; check write/move results; reset `busy` on error; exclude from iCloud backup if intended | P1 | S | Failure-path manual/automated test |
| `android/app/src/main/AndroidManifest.xml`, `Main.java`, `Bell.java` | `exported="false"` on `.Bell`; narrow JS bridge; retire or freeze old app | P1 | S | Manifest/bridge test |
| `glasses/main.js`, `glasses/build.sh` | Key in fragment; CI check that `www/g2.js` matches source; add answer timeout | P2 | S | Build drift check |
| `speak/Speak.cs` | Free unmanaged configs/strings; remove hard-coded struct offsets or pin engine version | P2 | M | ASan/valgrind or code review |
| `tests/*` | Add: backup round-trip, prompt-injection corpus, phone/remote approval, tracker merge updates, Go phone/link/symlink/redirect tests, Swift host test, generated-asset drift check | P0/P1 | M | The tests themselves |
| `README.md`, `SECURITY.md`, `docs/ecosystem.md`, `docs/android.md` | One platform capability table (Windows vs Mac/Linux), accurate security claims, mobile repository pointer, requirements table (already added) | P1 | S | Doc review against code |
| `www/library.js`, `www/quick.js`, `www/more.js` | Add tests for `rank/split/terms`; break giant regex tables into data files only if needed | P2 | M | Node tests |

## Test coverage gaps, ranked by risk

1. **Backup and restore**: no test drives `restoreFromFile`; trackers/ring are untested. (P0)
2. **Prompt injection**: no malicious email, file or web-page fixture. (P0)
3. **Approval paths**: no tests for phone/remote calls to send/delete/move tools, and no lock tests for background jobs. (P0)
4. **Sync data freshness**: current test asserts local-wins for an existing day; needs update semantics and concurrent-write tests. (P0)
5. **Go network safety**: no tests for `ecoFetch` private-IP/dial guard, MCP redirect header leak, sync symlink escape, or link token expiry/revoke. (P1)
6. **Phone server**: no Go tests for `phone.go`; no Windows parity tests for `Phone.cs`. (P1)
7. **iOS pairing**: no Swift tests; `tests/iphone.sh` does not run Swift unit checks. (P1)
8. **Installers/updaters**: no tests for bad signature, interrupted copy, rollback, disk-full. (P1)
9. **Generated assets**: no check that `www/g2.js`, Android `agent.js`/`when.js`, and sources match. (P2)
10. **Library and SDK expiry**: `library.js` has no tests; SDK lacks token expiry tests. (P2)

Existing checks that are good: `tests/syntax.test.mjs` across app scripts, `tests/core.test.mjs` tool safety, `tests/connectors.test.mjs` validation, `tests/sync.test.mjs` crypto/merge purity, `tests/ring.test.mjs`, `tests/ecosystem.test.mjs`, and the Go `ecosystem_test.go` flow tests.

## Suggested order of work

**Sprint 1 — data safety (smallest change with the biggest trust gain)**
1. One shared merge/restore module for Backup, Sync and phone share; complete restore; connector secret stripping.
2. Per-day `updatedAt` for trackers and ring days; Sync updates newer days; revision check on sync write.
3. Tests for backup round-trip, tracker merge, and secret stripping.

**Sprint 2 — access and safety correctness**
4. Tool risk classes + phone approval fix; lock guard for background jobs; Pilot key/deny-list fix; iOS host/key validation; CI secrets gating.
5. Go fixes: MCP redirect/header leak, `ecoFetch` private-IP guard, symlink-safe sync folder, constant-time Link tokens, fail-closed random; tests.
6. Prompt-injection corpus and fixes.

**Sprint 3 — reliability and parity**
7. Windows async server, body caps, error responses, verified Ollama install, atomic installers and rollback.
8. Windows ecosystem parity (or explicit hide + docs), shared op contract test.
9. Automation retry, disabled skills, MCP session reset, PBKDF2 raise.
10. Prompt/owner-profile extraction.

**Sprint 4 — product hardening**
11. Per-device phone sessions and revoke, Link token expiry, phone-link UX.
12. Mobile CI on PR/main, key in Keychain, Android receiver/bridge fix, old Android app retirement, generated-asset checks.
13. Accessibility fixes, documentation accuracy, signed release checksums.

## Limits of this audit

- sagi-phone is a separate repository and was not reviewed.
- No native client or browser UI was run; findings in Windows, iOS, Android and glasses code come from reading the source.
- Line numbers reflect the workspace at the time of the audit; the branch has uncommitted changes.
- Real Even R1 CSV exports, real Windows/macOS signing certificates and real phone hardware were not available.

## Files added by this audit

- `docs/audit.md` (this file). No app code, workflows or GitHub state were changed.

## Fix status (local changes, not yet pushed)

All items below are local and uncommitted. Checks run: `node --test` (196 pass, 0 fail), Go `vet` and `go test -count=1 ./...` in `helper/` (pass), `bash -n` on the Linux installers, and `git diff --check` (clean).

### Fixed

- Critical: C1 backup strips connector headers/env; C2/H10 full validated restore with rollback and checked saves; C3 tool risk classes and computer-only approval for send/delete/move/write/type; C4/M1 per-day timestamps and base-value merge; C5 sync file revision with retry; C6 Windows Pilot key/click/type Yes gate and deny list (static); C7 iOS full host and key validation (static); C8 CI signing secrets only on main push release jobs; C9 helper redirect/header/private-address guards; C10 hard-coded personal facts removed from prompts.
- High: H1 lock guard in background jobs; H2 failed automation restores markers and clears its timer; H3 disabled skills refused and hidden; H4 browser fetch redirect/host/timeout/body caps; H5 phone wrong-key sweep/cap and Windows fixed-time compare/atomic mail store (Windows static); H6 Link token expiry, constant-time compare, restricted CORS `/pair`, pending cap, safe randomness and debounced writes; H7 Windows hides Link/Connectors/Sync and docs state the limit; H8 start.ps1 body caps, error log and background update; H9 prompt-injection corpus tests; H10 restore is checked and rolls back.
- Medium/low: M2 symlink refusal in sync folder; M3 busy check for Link jobs; M5 staged atomic installers and rollback, Setup timeout/version check; M6 Windows SSRF/render redirect guards (static); M8 MCP session id reset; M9 PBKDF2 raised to 600,000 rounds (old data still decrypts); M10 Android `.Bell` exported=false, bridge narrowed (static), publishing retired; M11 iOS busy reset and save error reporting (static); M14 phone accessibility; low items (tracker dead code, extra/video guards, Swift save name, Sagi.cs startup error, iOS Keychain for `pcKey` (static), installer tests).
- New tests: `tests/backup.test.mjs`, `tests/install.test.mjs`, `tests/mobile.test.mjs`, plus added cases in existing test files. `mac/sagi-helper-*` were rebuilt from the fixed Go helper.

### Not fixed or partial

- Signed release checksums and Linux Ollama installer checksum/pinning: needs an offline signing key or a known good checksum; not faked.
- Windows native Features: Link, MCP connectors and Sync file are hidden on Windows and documented, not implemented.
- Phone per-device session tokens: not added because the change breaks existing phone apps and `sagi-phone`; the existing link protocol is kept and hardened. Use `docs/sagi-phone-checks.md` for the phone repository.
- `start.ps1`: body caps, error log and background update are done; other long requests still share one thread.
- Old Android app: WebView still exposes local `load`/`save` for bundled pages and cleartext stays for home Wi-Fi.
- Glasses: pairing still puts the key in the URL query (`?k=`), because `www/phone.js` and the generated `g2` files share that format.
- Go helper page rendering: the subresource/redirect guard was added on the Windows C# side; Go `page.go` was not changed.
- Not compiled or run here (no compiler, OS or device): C# (`act/`, `setup/`, `window/`), Swift (`ios/`, `window/`), Java (`android/`), PowerShell (`start.ps1`, `get.ps1`) and GitHub workflows. These are static changes and need a real build and test.
- `sagi-phone` repository was not in this workspace and was not audited or changed.

### Fresh review and location fixes (second pass)

- Review fixes: backup restore preserves local connector secrets, rolls back chats when a later save fails, and restores bills without hidden saves; phone approval treats dangerous words inside `mcp_*` connector tool names as send/delete/write/input; daily jobs and alerts do not lose a run when the app locks; tracker deletes leave sync stamps and a newer delete stamp removes the day on other computers; direct automation runs cannot overlap; Sync reports a failed local save; Windows skips starting Connectors and Sync; connector browser calls have a timeout, redirect host check and 1 MB cap; Go helper refuses non-regular sync files, rolls back failed Link saves, surfaces token-save errors, locks the phone port read and blocks hop-by-hop headers; Linux and Windows installers recover an interrupted folder swap and do not roll back a completed install on an optional step; iOS Keychain updates the existing item and does not drop settings when a key write fails.
- Location and weather: when no town is saved, the web app finds the town from the internet address (`get.geojs.io`, then `ipinfo.io`), saves it and uses its coordinates; the iPhone app does the same with `get.geojs.io`. `get_weather` accepts an empty place, and `weather_now`, the morning call, the day summary and "What is the weather?" use the saved town or find it. Geocoding retries the town name without state or country. A named unknown place never uses the owner's location. Changing the town clears the saved internet location. `loc` is left out of backups. This is stated in `SECURITY.md`.
- New tests in this pass: automatic weather location, geocode fallback, unknown place isolation, weather tool without place, connector tool risk names, backup connector secret keep and chat rollback, alert lock race, sync delete stamp, automation overlap, connector browser redirect and size limit.
