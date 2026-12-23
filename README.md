# Sagi AI

A private personal AI assistant that runs on your own Windows PC.
The name comes from Sri + Yasaswi + Geeta + Vani, and is said "SAH-ghee".

![Sagi home screen](docs/home.png)

![Talking with Sagi](docs/conversation.png)

## What Sagi can do

- Chat, with saved and searchable chats
- Talk: hands-free conversation, with speech recognition and a natural voice on your PC
- Read PDF, Word, Excel, PowerPoint and text files, and look at pictures
- Remember notes about you, and ask before saving new ones
- Keep a to-do list and show Windows reminders
- Help with jobs: compare a job post with your resume, improve resume lines, practice interviews
- Search the web when you turn it on
- Save answers as Word or PDF

## Install

You need Windows, [Ollama](https://ollama.com/download), and about 9 GB of free disk space. 16 GB of memory or more is best.

1. Download this project: **Code**, then **Download ZIP**.
2. Unzip it, open PowerShell in that folder, and run:

```powershell
Copy-Item . "$env:LOCALAPPDATA\Sagi" -Recurse -Force
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Sagi\install.ps1"
```

The setup downloads the AI model (about 7 GB) and the voice files (about 730 MB) once, checks the voice files, and adds Sagi to your Desktop and Start menu.

Web search needs a free Ollama account. Run `ollama signin` once.

## Privacy

Chats, notes, files and voice stay on your PC. When **Web** is on, only the search words (or the town, for weather) go online.

## How it is built

| Path | What it is |
|---|---|
| `www/` | The app: plain HTML, CSS and JavaScript, with no build step |
| `start.ps1` | Small local server, reminders and app window |
| `install.ps1` | Setup, shortcuts and voice downloads |
| `speak/Speak.cs` | Connects to the speech engine for speaking and listening |
| `voice/`, `speak/` | Speech engine files for Windows |
| `Sagi.modelfile` | Sagi's personality settings for Ollama |

## Other people's work used here

Qwen (through Ollama), sherpa-onnx, ONNX Runtime, Whisper, Kokoro, eSpeak NG data, PDF.js, and the Marcellus and Mukta fonts. Each keeps its own license. eSpeak NG is under GPL-3.0, so check the licenses before sharing Sagi publicly. Weather data comes from [Open-Meteo](https://open-meteo.com/).
