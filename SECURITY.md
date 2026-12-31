# Security

Sagi runs on your computer and can press keys, move files, and read mail. This page says what it is built to do, what it always asks about, and what leaves the machine.

The same rules apply to [Sagi Phone](https://github.com/Bhanu047/sagi-phone) when it is paired with this app.

## What stays on your computer

- Chats, notes, reminders, and files you open
- Your voice and recordings used for speech. Meeting notes do not keep the sound
- Email passwords. On Windows they are locked to your Windows account. On Mac they stay in the Keychain
- The secret inside the phone pairing code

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

- The phone page talks to your computer on your home Wi-Fi. The code contains a secret. Do not share a photo of that code.
- [Sagi Phone](https://github.com/Bhanu047/sagi-phone) can also act as a Bluetooth keyboard. Pair it only with a computer you control. On a work laptop, ask IT first. Unpair it from the computer's Bluetooth settings when you are done.
- Even G2 glasses support is experimental. The computer must be on, and the phone must be unlocked.

## Code signing (not done yet)

Windows and Mac builds are **not code-signed**. That is why the first open shows a warning. Signing needs a certificate that only you can buy and keep:

1. **Windows.** Get a code-signing certificate. Sign `Sagi-Setup.exe` with `signtool` before it is uploaded to Releases.
2. **Mac.** Join the Apple Developer Program. Sign the app with a Developer ID certificate and notarize it.
3. **Android (Sagi Phone).** Sign the APK with a keystore you keep offline. Do not put the keystore in the repo.

Until those are in place, download only from [this repository's Releases](https://github.com/Bhanu047/sagi-ai/releases) or from source you built yourself.

## Reporting a problem

Open an issue on this repo. Do not paste email passwords, the phone pairing code, or private files into the issue.
