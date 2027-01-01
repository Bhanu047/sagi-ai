# Security

Sagi runs on your computer and can press keys, move files, and read mail. This page says what it is built to do, what it always asks about, and what leaves the machine.

The same rules apply to [Sagi Phone](https://github.com/Bhanu047/sagi-phone) when it is paired with this app.

## What stays on your computer

- Chats, notes, reminders, and files you open
- Automatic backups of chats and settings, in Sagi's folder on your computer
- Your voice and recordings used for speech. Meeting notes do not keep the sound
- Email passwords. On Windows they are locked to your Windows account. On Mac they stay in the Keychain
- The secret inside the phone pairing code. On the iPhone app the computer pairing key is kept in the iOS Keychain, not in the plain settings file

## What can leave your computer

| Action | What is sent | Where |
|---|---|---|
| Web search | The search words only | A free Ollama account, after you sign in |
| Weather | The town name | Open-Meteo |
| Email | The message, to the account you connected | Gmail, Yahoo, or the mail app you use |
| Update check | A request for the latest release | GitHub |
| Phone away from home | The same traffic, encrypted | Tailscale, only if you install it |

Nothing else is uploaded. There is no account with Sagi and no crash report sent to a server.

## What always asks first

Sagi waits for your Yes (said, typed, or pressed) before it:

- Sends, changes, or deletes email
- Changes or deletes a file
- Closes programs
- Looks at your screen

Sending, changing, and deleting still ask even if you loosen **Files and apps**. Deleted files go to the Recycle Bin or Trash.

Sagi does not press keys, click, or close anything inside a terminal or a password manager. System folders, hidden folders, and app data are off limits.

## What you can turn off

- **Phone link.** It is off until you open **Sagi on my phone** and press **Turn on**. Turn it off again to stop the phone from reaching the computer. Use the home code only on Wi-Fi you trust.
- **Wake word.** "Hey Sagi" is off until you turn it on in settings.
- **Web search.** When **Web** is off, Sagi asks before it searches.
- **PIN.** You can lock Sagi with a PIN.

## Phone and glasses

- The phone page talks to your computer on your home Wi-Fi. The code contains a secret. Do not share a photo of that code. On the iPhone app, the computer pairing key is stored in the iOS Keychain and is removed from the plain settings file.
- The old Android app in this repository is retired. It is no longer signed or published; CI only builds it to check the old sources. The Android app is [Sagi Phone](https://github.com/Bhanu047/sagi-phone).
- [Sagi Phone](https://github.com/Bhanu047/sagi-phone) can also act as a Bluetooth keyboard. Pair it only with a computer you control. On a work laptop, ask IT first. Unpair it from the computer's Bluetooth settings when you are done.
- Even G2 glasses support is experimental. The computer must be on, and the phone must be unlocked.

## Weather and your town

When you ask for the weather and no town is saved, the app finds your town from your public internet address. It asks `get.geojs.io` first and `ipinfo.io` if that fails, and it saves the town on this computer. The iPhone app does the same with `get.geojs.io` when no town is saved. You can set or change your town in Settings. A named town is sent only to Open-Meteo for geocoding and weather.

## Code signing (not done yet)

Windows and Mac builds are **not code-signed**. That is why the first open shows a warning. Signing needs a certificate that only you can buy and keep:

The release workflow can sign for you. Add these secrets in GitHub (Settings → Secrets and variables → Actions). Signing secrets are used only by the release jobs that run for `main`; test jobs on pull requests never receive them. When the secrets are missing, the builds stay unsigned and nothing fails.

| Secret | What it is |
|---|---|
| `WIN_CERT_PFX_BASE64` | Your Windows code-signing certificate (`.pfx`), base64 encoded |
| `WIN_CERT_PASSWORD` | The password of that `.pfx` |
| `MAC_CERT_P12_BASE64` | Your Apple Developer ID Application certificate (`.p12`), base64 encoded |
| `MAC_CERT_PASSWORD` | The password of that `.p12` |
| `MAC_TEAM_ID` | Your Apple Developer team ID |
| `MAC_NOTARY_APPLE_ID` | The Apple ID you use for notarization |
| `MAC_NOTARY_PASSWORD` | An app-specific password for that Apple ID |

1. **Windows.** Get a code-signing certificate. Export it as `.pfx` and add the first two secrets. The workflow signs `Sagi-Setup.exe` with `signtool` before it is uploaded to Releases.
2. **Mac.** Join the Apple Developer Program. Export your Developer ID Application certificate as `.p12` and add the Mac secrets. The workflow signs and notarizes `Install Sagi.app` before it is zipped.
3. **Android (Sagi Phone).** Sign the APK with a keystore you keep offline, in the [sagi-phone](https://github.com/Bhanu047/sagi-phone) repo. Do not put the keystore in the repo.

Until those are in place, download only from [this repository's Releases](https://github.com/Bhanu047/sagi-ai/releases) or from source you built yourself.

## Reporting a problem

Open an issue on this repo. Do not paste email passwords, the phone pairing code, or private files into the issue.
