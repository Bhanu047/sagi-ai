# Sagi AI

**SAGI — Smart Adaptive Generative Intelligence.**

**A free, private AI assistant that runs entirely on your own computer.**

Talk to it. Let it control your Windows, Mac or Linux PC. Find files, handle email, set reminders, practice interviews, and more — without sending your data to the cloud.

Created by [Bhanu Vejendla](https://bhanuvejendla.com).

![Sagi's home: your plan, sleep, meals, mood and Sagi on one dashboard](docs/home.png)

## Quick start

You need about 10 GB of free disk space and 8 GB of memory or more. 16 GB or more is best. Each platform has its own needs: see [Hardware and system requirements](#hardware-and-system-requirements).

| Platform | Download | Then |
|---|---|---|
| **Windows** | [Sagi-Setup.exe](https://github.com/Bhanu047/sagi-ai/releases/latest/download/Sagi-Setup.exe) | Open it → **Install** |
| **Mac** | [Sagi-Mac-Setup.zip](https://github.com/Bhanu047/sagi-ai/releases/latest/download/Sagi-Mac-Setup.zip) | Open the zip → **Install Sagi** |
| **Linux** (Mint / Ubuntu) | [install-linux.sh](https://github.com/Bhanu047/sagi-ai/raw/main/install-linux.sh) | `bash ~/Downloads/install-linux.sh` |

First launch will show a security warning (the app is not yet code-signed). On Windows click **More info → Run anyway**. On Mac go to **System Settings → Privacy & Security → Open Anyway**.

One-line install options and more details are in the [Install](#install) section below.

## What it can do

- **Control your computer** — keys, mouse, windows, volume, Wi-Fi, wallpaper, and more. Dangerous actions always ask for your Yes first.
- **Voice** — hands-free talk with “Hey Sagi”, natural speech, and support for many accents and languages.
- **Files & email** — read, search, write and send (Gmail/Yahoo). Always asks before changing or deleting anything.
- **Your day** — calendar, reminders, to-do list, morning briefing, meeting notes.
- **Phone companion** — use it from your phone over Wi-Fi (or with [Sagi Phone](https://github.com/Bhanu047/sagi-phone) for a full Android desk companion).
- **Privacy first** — chats, files and voice stay on your machine with local Ollama. Only search queries (or town name for weather) leave your computer. If you choose a remote AI engine, your messages go to that engine.
- **Sagi Core** — one brain for models, memory and safety. It picks the right model for each task, keeps what you ask it to remember in one place, and asks your Yes before actions that change things. It works offline with local Ollama.
- **Your AI engine** — use local Ollama by default, or connect any OpenAI-compatible engine, such as LM Studio, vLLM, OmniRoute or a cloud service. Add next engines too: if one is busy, out of tokens or fails, Sagi uses the next engine in the list. OmniRoute works as an engine with base address `http://127.0.0.1:20128/v1` and model `auto`. Sagi streams answers, sends tools and pictures, and supports JSON mode. Engine keys stay on this computer and are never synced or put in backups.
- **Custom instructions** — set standing rules for every chat in Settings, and pick from 13 built-in skills, including deep research, compare options, study plan, trip plan, meeting brief, explain code and Wikipedia summary.
- **Projects** — keep one topic together with a local project, standing instructions and its own chats. Export any chat as a Markdown file from Tools.
- **Even R1 ring** — import the health export from the Even Realities app (a ZIP with CSV files) to keep your sleep, heart rate, HRV, blood oxygen, skin temperature, steps and calories in Sagi. Ring sleep fills the Sleep tracker, and you can ask Sagi about the numbers. Sagi can also pick up a new export from your Downloads folder by itself. Open **Even R1** in the sidebar.
- **Ecosystem** — connect other apps with Sagi Link and its SDK, install skills, add MCP connectors (the desktop helper removes the CORS limit), sync your computers with a locked file, and let automations start tasks while Sagi is open or from a paired app. Open it from **Ecosystem** in the sidebar. On Windows, Skills and Automations work; Sagi Link, MCP connectors and file Sync need the Mac or Linux app.

See the full list further down.

![Talk with Sagi inside a project: clear answers, with the project instructions kept](docs/chat.png)

![Sagi shows each email and waits for your Yes before she sends it](docs/yes.png)

![Ask about your Even R1 ring: sleep, heart rate, HRV, oxygen and steps](docs/ring-chat.png)

![Even R1: import the Even Realities health export and keep each day on this computer](docs/ring.png)

![Projects keep one topic, its instructions and its chats together](docs/projects.png)

![Ecosystem: install skills, connect apps, sync computers and set automations](docs/ecosystem.png)

![Automations: let Sagi start a task at a set time](docs/automations.png)

![Choose a local or OpenAI-compatible AI engine, and add next engines if one fails](docs/engines.png)

![Sagi Core: one brain for models, memory and safety](docs/core.png)

![Appearance: light, dark or automatic theme, four accent colors and bigger text](docs/appearance.png)

*The answers in these pictures are sample text.*

## Status

This is an early but usable version. Core features (chat, voice, computer control, files, reminders) work well. Some advanced pieces (glasses support, multi-language voices, meeting notes) are still experimental. Please open an issue if something breaks.

### Known limitations

- Needs a 64-bit computer with 8 GB of memory or more and about 10 GB of free disk space. 16 GB or more is best; on 8 GB, Sagi uses the smaller AI model.
- The app is not yet code-signed, so Windows and Mac show a security warning on first run.
- Web search requires a free Ollama account.
- Phone companion requires your computer to be on (or use the separate [Sagi Phone](https://github.com/Bhanu047/sagi-phone) app for on-device AI).
- On Windows, the Ecosystem hub has Skills and Automations. Sagi Link, MCP connectors and the Sync file need the Mac or Linux app.
- Glasses support and some multi-language voices are still experimental.
- Sagi can make mistakes — always check important facts, especially health, legal or money topics.

## Full feature list

- Control the whole computer, on Windows, Mac and Linux:
  - Press any key or shortcut: "Press Ctrl Shift T", "Press down 3 times". Shortcuts that close or delete something ask first
  - Use the mouse: "Click", "Right click", "Double click", "Scroll down a lot"
  - "Close everything except Chrome": Sagi shows the list first, and closes only after your Yes
  - Turn Wi-Fi and Bluetooth on or off, put the computer in dark or light mode, and "Set beach.jpg as my wallpaper"
  - Change the volume of one program: "Turn Spotify down", "Mute Chrome"
  - Windows by name: "Maximize Chrome", "Put Word on the left", "Move Chrome to the other screen"
  - Sagi never presses keys, clicks or closes anything in a terminal or a password manager
- Pick a light, dark or automatic theme, one of four accent colors, and bigger text in Appearance
- Ask Sagi about her own app: "open Settings", "open Look" or "open Phone"
- "Undo that" takes back a file Sagi moved, renamed or made, or a reminder she set
- Lock Sagi with a PIN
- Save a backup by itself: once a day and when Sagi starts. The last 7 stay in Sagi's folder on your computer
- Chat, with saved and searchable chats
- Set custom instructions for every chat, and save standing instructions for each project in Projects
- Choose your AI engine: local Ollama by default, or any OpenAI-compatible engine such as LM Studio, vLLM, OmniRoute or a cloud service. Add next engines so Sagi moves to the next token or model when one runs out or fails. A remote engine receives your messages; the keys stay on this computer
- Pick from 13 built-in skills: explain simply, polish an email, study notes, deep research brief, compare options, study plan, trip plan, meeting brief, explain code, GitHub repo look-up, public holidays, book search and Wikipedia summary
- Group chats in Projects with standing instructions, and export any chat as Markdown
- Say "Hey Sagi" to start talking (turn it on in settings). On Windows, Sagi can stay ready near the clock after you close the window
- Talk: hands-free conversation, with speech recognition and a natural voice on your PC
- Understand many accents and many languages. Sagi finds out by herself which language you speak, and answers in it
- Read PDF, Word, Excel, PowerPoint and text files, and look at pictures
- Remember what you ask it to, and forget it when you say so
- Keep a to-do list, show reminders, and set alarms and timers
- Change the volume and brightness, take a screenshot, put the computer to sleep or shut it down
- Start routines like "movie mode", and make your own by saying it
- Type into other programs
- Give you a morning call: weather, calendar, reminders and new email, at your time
- Remember your bills, spending and important dates (passport, visa, insurance), and warn you in time
- Even R1 ring health data: import the Even Realities app export (ZIP or CSV) and keep sleep, heart rate, HRV, blood oxygen, skin temperature, steps and calories. Auto import checks a folder for new exports while Sagi is open
- Translate live between two people, by voice
- Speak up by herself: before a meeting, and when somebody you wait for sends an email
- Control lights, TV, AC and more at home, through the free Home Assistant
- Know your voice, so that email, files and the calendar open by voice only for you
- Prepare WhatsApp and text messages, and start calls
- Sum up YouTube videos, and find free pictures
- Help with jobs: compare a job post with your resume, improve resume lines, practice interviews
- Say "Good morning" for a short summary of your day: weather, calendar, to-do list and new email
- Read your Google Calendar, and prepare new events
- Look at your screen and explain what is on it, after your Yes
- Find what you talked about in older chats
- Search the web, read a website for you, and check the weather
- Read, search, write and send email with Gmail or Yahoo. For Outlook, Sagi prepares the email and you press Send
- Connect other email too: use the IMAP and SMTP server addresses from your email provider
- Find, read, open, make, move and delete files, and open apps and websites, in the browser you name
- Save answers as Word or PDF, or export a whole chat as Markdown
- Answer questions from your own documents: choose a folder, then ask "when does my lease end?"
- Do daily jobs by itself: "Every morning at 8, read me the news"
- Keep a list of your job applications, with reminders to follow up
- Take meeting notes: a summary, the decisions and a to-do list. The sound is never saved
- Quick key: select text in any program and press Ctrl + Alt + S (Control + Option + S on Mac) to fix, shorten or translate it
- Change the volume, control music and lock the computer
- Work on your phone, with the same chats: scan a code once. Your computer must be on

## Hardware and system requirements

| App | Platform | Minimum memory | Best memory | Operating system | Free disk |
|---|---|---|---|---|---|
| Sagi desktop | Windows PC | 8 GB | 16 GB or more | 64-bit Windows 10 or 11 | ~10 GB |
| Sagi desktop | Mac | 8 GB | 16 GB or more | Intel or Apple chip; macOS 13 or newer for Sagi's own window (older macOS opens in the browser) | ~10 GB |
| Sagi desktop | Linux | 8 GB | 16 GB or more | Linux Mint or Ubuntu on a normal x86-64 PC, with the X11 desktop | ~10 GB |
| Sagi Phone | Android phone | 6 GB, 64-bit | — | Android 9 or newer | 3 GB free |
| Sagi on iPhone | iPhone | 6 GB | — | iOS 17 or newer (iPhone 12 Pro or 13 Pro, and iPhone 14 or newer) | 3 GB free |

- **The AI model depends on memory.** On a computer with less than 12 GB of memory (for example 8 GB), the desktop setup installs the smaller AI model (about 4 GB) instead of the main model (about 7 GB). It downloads and answers faster, but it makes more mistakes. A computer with 16 GB or more gets the main model.
- **Desktop and phone numbers are different apps.** Sagi desktop runs the AI on the computer and needs 8 GB or more. Sagi Phone and Sagi on iPhone run the AI inside the phone and need 6 GB. The two numbers are not in conflict.
- **Phone guides.** See [Sagi Phone](https://github.com/Bhanu047/sagi-phone) for Android and [docs/iphone.md](docs/iphone.md) for iPhone.

## Install

You need about 10 GB of free disk space and 8 GB of memory or more. 16 GB or more is best. With 8 GB, Sagi sets up a smaller AI by herself (about 4 GB): it is quicker to download, but it makes more mistakes. The setup also installs [Ollama](https://ollama.com), the free AI engine, when it is missing. No admin password is needed.

### The easy way: download and open

| | Download | Then |
|---|---|---|
| **Windows** | [Sagi-Setup.exe](https://github.com/Bhanu047/sagi-ai/releases/latest/download/Sagi-Setup.exe) | Open it and press **Install** |
| **Mac** | [Sagi-Mac-Setup.zip](https://github.com/Bhanu047/sagi-ai/releases/latest/download/Sagi-Mac-Setup.zip) | Open the zip, then open **Install Sagi** |
| **Linux Mint** (and Ubuntu) | [install-linux.sh](https://github.com/Bhanu047/sagi-ai/raw/main/install-linux.sh) | In the Terminal: `bash ~/Downloads/install-linux.sh` |

The first time, your computer warns you, because Sagi is new and not yet signed by a paid certificate:

- **Windows** says "Windows protected your PC". Press **More info**, then **Run anyway**.
- **Mac** says it cannot check the app. Press **Done**. Then open **System Settings → Privacy & Security**, scroll down and press **Open Anyway** next to "Install Sagi". On older Macs you can right-click the app and choose **Open**.

### Or with one line

#### Linux Mint (XFCE, Cinnamon or MATE) and Ubuntu

Open the **Terminal** and paste:

```bash
curl -fsSL https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/install-linux.sh | bash
```

It asks for your password once, to add a few small programs from Linux Mint's own software list (for windows, typing, music and the keyring), Chromium if you have no Chrome-type browser, and Ollama. Then Sagi is in the app menu as **Sagi AI**. Her files stay in your home folder, in `~/.local/share/sagi-ai`. Works on normal PCs (x86-64) with the X11 desktop that Linux Mint uses.

#### Mac

Open **Terminal** and paste:

```bash
curl -fsSL https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/install.sh | bash
```

This adds **Sagi AI** to the Applications folder in your home folder. It works on Macs with Apple chips and on Intel Macs. On macOS 13 or newer, Sagi opens in its own window and asks once if it may use the microphone. On older Macs it opens in your browser.

#### Windows

Open **PowerShell** and paste:

```powershell
irm https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/get.ps1 | iex
```

This adds Sagi AI to your Desktop and Start menu.

The setup downloads the AI model (about 7 GB) and the voice files (about 730 MB) once, and checks the voice files.

More downloads come by themselves in the background, once: better listening for every accent (670 MB) and, only when you speak an Indian language, better listening and a voice for it (570 MB) and a second AI that speaks it naturally (6.6 GB, on computers with enough memory).

To make it yours, open **Settings** and type your name.

## Updates

When a new version is ready, Sagi shows an **Update** button. Press it once. Your chats, notes and settings stay. Each version is also on the [Releases](https://github.com/Bhanu047/sagi-ai/releases/latest) page.

## Email and files

Sagi asks and waits for your **Yes** (say it, type it or press it) before it reads, opens, sends, changes or deletes anything. You can change this under **Files and apps**, but sending, changing and deleting always ask.

- To connect email, open **Email** in the sidebar. Gmail and Yahoo need an *app password*, and Sagi shows the steps. It is locked with your Windows account, or kept in your Mac's Keychain.
- System folders, hidden folders and app data are off limits. Deleted files go to the Recycle Bin or Trash.

## Web search

Web search needs a free Ollama account. Ask Sagi something about today, then press **Set up web search** and sign in once. When **Web** is on, Sagi searches without asking. When it is off, it asks first.

## Your phone

Open **Sagi on my phone** in the sidebar, press **Turn on** and scan the code with your phone. The phone talks straight to your computer over your home Wi-Fi, and needs the secret key inside the code. When something needs your **Yes**, Sagi asks for it on the phone.

To use it away from home, install the free app [Tailscale](https://tailscale.com) on both devices. Sagi then shows a second code that works from anywhere, encrypted.

The phone page is off until you turn it on. Use the home code only on Wi-Fi that you trust.

### Sagi for iPhone and Android (test versions)

There are also real phone apps with the AI (Qwen) **inside the phone**. It works when your computer is off, and shares chats, the to-do list and reminders with it. How to install: [iPhone](docs/iphone.md), [Android](https://github.com/Bhanu047/sagi-phone).

### Sagi in Even G2 glasses

Speak to the glasses and read the answer in them. The first time, sign in at [hub.evenrealities.com/login](https://hub.evenrealities.com/login) with the account of your Even Realities app, then close the app fully and open it again. Now **Even Hub** in the app has a developer section at the top right. Press **Scan QR** there. On your computer, open **Sagi on my phone**, then **My smart glasses**, and scan the code. Your computer must be on, and the phone unlocked.

## Privacy

Chats, notes, files and voice stay on your computer. When Sagi searches the web, only the search words (or the town, for weather) go online. Email goes straight between your computer and your email company. Sagi also asks GitHub if there is a new version.

## How it is built

| Path | What it is |
|---|---|
| `www/` | The app: plain HTML, CSS and JavaScript, with no build step |
| `start.ps1`, `install.ps1` | Windows: local server, reminders, app window and setup |
| `act/Act.cs` | Windows: files, apps and email, with the safety limits |
| `ios/`, `glasses/` | The iPhone app, and the page for the Even G2 glasses |
| `android/` | An older version of the Android app. The new one is in [Sagi Phone](https://github.com/Bhanu047/sagi-phone) |
| `act/Phone.cs`, `helper/phone.go` | The small server for your phone |
| `get.ps1` | Windows: installs or updates Sagi |
| `window/Sagi.cs` | Sagi's own window on Windows. The setup builds it on your computer |
| `window/Sagi.swift` | Sagi's own window on Mac. GitHub builds it for each release |
| `helper/`, `install.sh` | Mac: the same jobs, written in Go. `mac/` holds the built helper |
| `speak/Speak.cs` | Connects to the speech engine for speaking and listening |
| `voice/`, `speak/` | Speech engine files for Windows |
| `Sagi.modelfile` | Sagi's personality settings for Ollama |

## Good to know

- This is an early version. If something breaks, please open an issue and paste the error.
- Sagi can make mistakes. Check important facts, and ask a professional about health, legal or money decisions.
- To remove Sagi, delete its folder and the Sagi AI icon. The folder is `%LOCALAPPDATA%\Sagi` on Windows and `~/Library/Application Support/Sagi` on Mac. This also deletes your chats.

## Tests

```bash
node --test
```

They check how Sagi understands times and reminders, chooses parts of long files, and hears goodbyes. They need Node 22 and nothing else. On GitHub, each change is also installed on real Windows and Mac computers, where Sagi has to listen, speak, save a reminder, work with files, answer a phone, and use a pretend email server. When all of that passes on `main`, a new release is made by itself.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for project structure, how to run tests, and how to submit issues or pull requests.

## License

Sagi is free software under the [GNU General Public License v3.0](LICENSE). You can use, change and share it. If you share a changed version, share its source code under the same license.

It is built with these projects, which keep their own licenses:

| Project | Used for | License |
|---|---|---|
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.13.0 and 2.0.4 | Speech engine (files are unchanged) | Apache-2.0 |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng) | Pronunciation, inside the speech engine | GPL-3.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Runs the voice models | MIT |
| [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) | Speaking voice | Apache-2.0 |
| [Whisper](https://github.com/openai/whisper) | Understanding speech | MIT |
| [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) by NVIDIA | Better listening (optional download, converted by the sherpa-onnx project) | CC-BY-4.0 |
| [Omnilingual ASR](https://github.com/facebookresearch/omnilingual-asr) by Meta | Listening in Telugu, Hindi and Tamil (optional download, converted by the sherpa-onnx project) | Apache-2.0 |
| [Even Hub SDK](https://www.npmjs.com/package/@evenrealities/even_hub_sdk) 0.0.16 by Even Realities | Talking to the G2 glasses (inside `www/g2.js`) | MIT |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) b12939 | Runs Qwen inside the phone apps | MIT |
| [ZXing](https://github.com/zxing/zxing) 3.5.3 | Reads the code in the Android app | Apache-2.0 |
| [IndicConformer](https://github.com/AI4Bharat/IndicConformerASR) by AI4Bharat, converted by [csndhanasekar](https://huggingface.co/csndhanasekar) and [parismitaglobalsolutions](https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx) | Better listening in Telugu, Tamil and Hindi (optional download) | MIT, Apache-2.0 |
| [VITS Rasa 13](https://huggingface.co/ai4bharat/vits_rasa_13) by AI4Bharat, [converted by MatiasLin](https://huggingface.co/MatiasLin/sherpa-onnx-vits-rasa-13) | Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali, Punjabi and Nepali voices (optional download, with a fixed mood added) | CC-BY-4.0 |
| [Piper voices](https://huggingface.co/rhasspy/piper-voices): Thorsten, Siwis, Claude, Faber, Nathalie, Gosia, Jirka, NST, Mihai, VAIS-1000 | German, French, Spanish, Portuguese, Dutch, Polish, Czech, Swedish, Romanian and Vietnamese voices (optional download) | CC0, CC-BY-4.0 (Siwis, VAIS-1000), Apache-2.0 (Claude) |
| [Padmavathi](https://huggingface.co/rhasspy/piper-voices/tree/main/te/te_IN/padmavathi) voice for Piper | Telugu voice (optional download, with notes added for the engine) | CC-BY-4.0 |
| [purego](https://github.com/ebitengine/purego) | Connects the Mac helper to the speech engine | Apache-2.0 |
| [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | Sagi's own window on Windows | Microsoft's BSD-style license |
| [PDF.js](https://github.com/mozilla/pdf.js) | Reading PDF files | Apache-2.0 |
| [Marcellus](https://fonts.google.com/specimen/Marcellus) and [Mukta](https://fonts.google.com/specimen/Mukta) | Fonts | OFL-1.1 |

The AI model is Qwen, downloaded through [Ollama](https://ollama.com). Weather data is from [Open-Meteo](https://open-meteo.com/), free for non-commercial use.
