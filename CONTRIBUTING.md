# Contributing to Sagi AI

Thanks for your interest in improving Sagi.

## Project structure (high level)

| Path | What it is |
|---|---|
| `www/` | Main app UI (plain HTML, CSS, JS — no build step) |
| `act/` | Windows helpers (C#) for files, apps, email, phone bridge |
| `helper/` | Mac helpers (Go) for the same jobs |
| `window/` | Native window wrappers (C# on Windows, Swift on Mac) |
| `speak/`, `voice/` | Speech engine integration |
| `android/` | Older Android app (the current one lives in [sagi-phone](https://github.com/Bhanu047/sagi-phone)) |
| `ios/`, `glasses/` | iPhone app and Even G2 glasses support |
| `docs/` | Screenshots and platform notes |

## Running tests

```bash
node --test
```

Requires Node 22. These cover time parsing, reminders, file handling, and goodbye detection.

On every push to `main`, GitHub Actions also installs and tests Sagi on real Windows and Mac runners (voice, files, reminders, phone bridge, mock email).

## How to help

1. **Bugs** — Open an issue and include the platform (Windows / Mac / Linux), Sagi version, and the exact error or unexpected behavior. Logs from the app are very helpful.
2. **Features** — Open an issue first to discuss scope. Large changes are easier when we agree on the approach early.
3. **Pull requests** — Keep them focused. One clear change is better than a large mixed PR. Tests should still pass.

## Style notes

- Prefer plain, readable code over clever abstractions.
- Safety first: any action that closes apps, deletes files, or sends email must ask the user for confirmation.
- Keep the UI and personality consistent with the existing designs and voice.

## Questions

Open an issue or reach out via the contact on [bhanuvejendla.com](https://bhanuvejendla.com).
