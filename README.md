# Sagi AI

A free, private AI assistant that runs on your own Windows PC or Mac. Talk to it, ask about your files, set reminders and practice for job interviews. I made it for myself, and I am sharing it so anyone who needs an assistant like this can use it too.

![Sagi home screen](docs/home.png)

![Talking with Sagi](docs/conversation.png)

![Job helper](docs/job-helper.png)

*The answers in these pictures are sample text.*

## What Sagi can do

- Chat, with saved and searchable chats
- Talk: hands-free conversation, with speech recognition and a natural voice on your PC
- Read PDF, Word, Excel, PowerPoint and text files, and look at pictures
- Remember notes about you, and ask before saving new ones
- Keep a to-do list and show reminders
- Help with jobs: compare a job post with your resume, improve resume lines, practice interviews
- Search the web when you turn it on
- Save answers as Word or PDF

## Install

You need [Ollama](https://ollama.com/download) and about 9 GB of free disk space. 16 GB of memory or more is best.

### Mac

Open **Terminal** and paste:

```bash
curl -fsSL https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/install.sh | bash
```

This adds **Sagi AI** to the Applications folder in your home folder. It works on Macs with Apple chips and on Intel Macs. Chrome or Edge gives the best experience, with Sagi in its own window. Without them, Sagi opens in Safari.

### Windows

1. Download this project: **Code**, then **Download ZIP**.
2. Unzip it, open PowerShell in that folder, and run:

```powershell
Get-ChildItem -Recurse | Unblock-File
New-Item "$env:LOCALAPPDATA\Sagi" -ItemType Directory -Force | Out-Null
Copy-Item .\* "$env:LOCALAPPDATA\Sagi" -Recurse -Force
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Sagi\install.ps1"
```

This adds Sagi AI to your Desktop and Start menu.

The setup downloads the AI model (about 7 GB) and the voice files (about 730 MB) once, and checks the voice files.

To make it yours, open **Memory and settings** and type your name.

Web search needs a free Ollama account. Run `ollama signin` once.

## Privacy

Chats, notes, files and voice stay on your computer. When **Web** is on, only the search words (or the town, for weather) go online.

## How it is built

| Path | What it is |
|---|---|
| `www/` | The app: plain HTML, CSS and JavaScript, with no build step |
| `start.ps1`, `install.ps1` | Windows: local server, reminders, app window and setup |
| `window/Sagi.cs` | Sagi's own window on Windows. The setup builds it on your computer |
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

They check how Sagi understands times and reminders, chooses parts of long files, and hears goodbyes. They need Node 22 and nothing else. On GitHub, each change is also installed on real Windows and Mac computers, where Sagi has to listen, speak and save a reminder.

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
| [purego](https://github.com/ebitengine/purego) | Connects the Mac helper to the speech engine | Apache-2.0 |
| [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | Sagi's own window on Windows | Microsoft's BSD-style license |
| [PDF.js](https://github.com/mozilla/pdf.js) | Reading PDF files | Apache-2.0 |
| [Marcellus](https://fonts.google.com/specimen/Marcellus) and [Mukta](https://fonts.google.com/specimen/Mukta) | Fonts | OFL-1.1 |

The AI model is Qwen, downloaded through [Ollama](https://ollama.com). Weather data is from [Open-Meteo](https://open-meteo.com/), free for non-commercial use.
