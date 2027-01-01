# Sagi Ecosystem

**SAGI — Smart Adaptive Generative Intelligence.**

Sagi is more than one window. The **Ecosystem** hub joins these parts into one private system:

- **Sagi Core**: one brain for models, memory and safety.
- **Sagi Link**: a small local API and SDK so other apps and devices can use Sagi.
- **Skills**: installable helpers and web tools with clear permissions.
- **Connectors**: MCP servers that add their tools to Sagi.
- **Sync**: private, locked sync across your computers.
- **Automations**: rules so Sagi starts tasks by itself.

Open the hub from **Ecosystem** in the sidebar, or say “open Ecosystem”.

## AI engine

Sagi uses Ollama on this computer by default. In **Settings → More settings → AI engine**, choose **OpenAI-compatible engine** to use another local or cloud engine (LM Studio, vLLM, llama.cpp or a hosted service). Enter the base address (for example `http://127.0.0.1:1234/v1`), a model name and an optional API key.

- `https://` is required for a remote engine. `http` is accepted only for `localhost`, `127.0.0.1`, `::1` and `.local` names.
- Sagi checks `GET <base>/models`, then sends chat and tool calls to `POST <base>/chat/completions`.
- Streaming replies become Sagi's normal stream, including tool calls and thinking text when the engine sends it.
- Pictures are sent as image data URLs when the engine can read pictures. Tools that ask for JSON use `response_format: { type: "json_object" }` with a schema note.
- Messages and tool results go to the selected engine. A remote engine receives your messages; only use an engine you trust.

**Next engines:** **Add another engine** in Settings makes an ordered list in `set.engine.chain`. Sagi tries the first engine, then the next ones when an engine fails, returns 402, 401, 403, 404, 408, 425, 429 or a 5xx error, or cannot be reached. A 400 or other bad request stops at once. Each engine uses its own address, model, key and picture setting. A streamed answer falls back only before the stream starts. The Settings test and Core status show which engine is in use, such as engine 2 of 3.

**OmniRoute:** OmniRoute is a separate free AI gateway that routes across many providers and runs at `http://127.0.0.1:20128/v1`. Sagi can use it as an OpenAI-compatible engine with base address `http://127.0.0.1:20128/v1` and model `auto` (or a saved combo name). OmniRoute then does its own routing and retry between providers. Sagi's next-engine list works without OmniRoute and can include OmniRoute as one entry.

The address, model and keys stay on this computer in `set.engine`. All keys, including keys for next engines, are removed from exported backups, and engine settings are never part of Sync. Ollama stays the default when no engine is chosen.

## Even R1 ring

The Even Hub SDK does not give apps the R1 ring's health data. Sagi instead reads the Even Realities app's own export. In the app open **Health**, press the settings icon, then **Export Health data**. The export is a ZIP (`Even_health_data_YYYYMMDD.zip`) with seven CSV files: sleep, heart rate, HRV, blood oxygen, skin temperature, steps and calories.

Open **Even R1** in the sidebar and press **Import ZIP or CSV**. Sagi can also read the CSV files directly if the ZIP was opened first.

- **Auto import** is on by default. While Sagi is open, Sagi's desktop helper looks in the chosen folder (Downloads by default) for the newest `Even_health_data...zip`. A new export is read and saved by itself; the same file is not read twice. **Check folder now** runs the same check at once. Auto import needs the desktop helper (Mac, Linux or Windows).
- Data is kept in `set.track.ring`, one record for each local day. Ring sleep also fills the Sleep tracker for the wake day, marked `src: "ring"`; a manual sleep entry is not overwritten.
- Sagi adds the last 7 days of ring numbers to the chat context, and the read-only `ring_health` tool returns up to 60 days when asked about sleep or health numbers.
- Ring data is included in Backup and in Sync with the other trackers. The settings for the folder and the last imported file stay on this computer.

The numbers are general wellness data from the ring, not medical advice.

## Custom instructions

**Settings → Custom instructions** saves up to 2,000 characters of standing rules (`set.custom`). Sagi adds them to the system prompt of every chat, after the persona and before project and memory notes. Custom instructions travel with Sync; backup restore fills them when the current value is empty. Project instructions still apply only to chats inside that project.

## Projects

Projects keep one topic together. Open **Projects** in the sidebar to make a local workspace with a name and standing instructions. **New chat** starts a chat inside that project, and Sagi adds the project instructions to the system prompt for every chat in it. The project line above the message box shows the active project and lets you leave it. Chats can be exported as Markdown from **Tools → Export chat**. Projects live in `set.projects` and travel with Backup and Sync, together with their chats.

## Sagi Link

Sagi Link is off by default. Turn it on under **Ecosystem → Link**, then approve each app.

The API listens on this computer only:

- Base address: `http://localhost:8765/link/v1`
- SDK file: `/sagi-sdk.js` in Sagi's web folder (also loadable at `http://localhost:8765/sagi-sdk.js`).

### Use the SDK

```js
// In another app on the same computer.
const SagiSDK = require('./sagi-sdk.js'); // or load /sagi-sdk.js with a script tag

const sagi = await SagiSDK.pair('My app', ['read', 'ask', 'remember', 'notify']);
// Sagi shows a code. The owner opens Ecosystem → Link and presses Approve.

const info = await sagi.status();
const answer = await sagi.ask('Summarize what is on my calendar today.');
await sagi.remember('I prefer short answers.');
await sagi.notify('Your files are ready.');
await sagi.runAutomation('Morning plan');
```

`pair()` shows the pairing code through `onCode(code)` and waits for the owner. It returns a ready client.

### Scopes

| Scope | Lets the app | Endpoint |
| --- | --- | --- |
| `read` | Read Sagi's state | `GET /status` |
| `ask` | Ask Sagi a question | `POST /ask`, then `GET /result?id=` |
| `remember` | Add a memory note | `POST /remember`, then `GET /result?id=` |
| `notify` | Show a desktop notice | `POST /notify` |
| `automate` | Run one saved automation by name or id | `POST /automate`, then `GET /result?id=` |

Pairing endpoints: `POST /pair {name, scopes}` and `GET /pair?id=`. All app calls use `Authorization: Bearer <token>`.

The Sagi page answers waiting jobs while Sagi is open. `ask` jobs use Sagi Core with memory, not computer tools. “Remember” notes pass the same checks as Core memory and refuse passwords and card numbers. `automate` jobs run an installed, turned-on automation with the normal safety rules; they do not use up the next scheduled time, and they wait while Sagi is busy. Revoke any app in **Ecosystem → Link**.

## Skills

A skill is a small JSON file. Two kinds exist:

1. **Prompt skill**: saves a prompt with optional inputs.
2. **Web skill**: gives Sagi one read-only tool. It can open only `https` sites listed in its permissions.

```json
{
  "id": "my-skill",
  "name": "My skill",
  "version": "1.0",
  "description": "What it does.",
  "prompt": "Rewrite this so it is short and clear:\n\n{{text}}",
  "inputs": [{ "name": "text", "label": "Your text", "required": true }]
}
```

Web skill example:

```json
{
  "id": "my-lookup",
  "name": "My lookup",
  "description": "Looks up a public fact.",
  "permissions": { "hosts": ["api.example.com"] },
  "tool": {
    "name": "lookup",
    "about": "Look up one public fact.",
    "args": { "word": { "description": "The word to look up" } },
    "url": "https://api.example.com/lookup?q={{word}}"
  }
}
```

Web tools join Sagi's tools as `skill_<name>` and use the normal Yes card. The helper fetches only `https` GET/POST requests, keeps the request inside the skill's allowed hosts also after redirects, and returns at most 2 MB. Results are marked as outside information.

Install skills from the catalog, paste JSON, or load an JSON file from an `https` address. Stored in `set.skills`.

The built-in catalog has 13 skills. Prompt skills: explain simply, polish an email, study notes, deep research brief, compare options, study plan, trip plan, meeting brief and explain code. Web skills: GitHub repo look-up, public holidays, book search and Wikipedia summary.

## Connectors (MCP)

Connectors add tools from MCP servers:

- **Remote MCP**: a `https://` URL, or `http` only for `localhost`, `127.0.0.1`, `::1` or a `.local` name (Streamable HTTP, JSON or SSE replies, session header). On Mac and Linux with the desktop helper, the helper sends each request, so the remote server does not need CORS support. The helper refuses redirects to another host and to local/private addresses, sends only POST and returns at most 2 MB. The Connectors tab is hidden on Windows because it needs the Mac/Linux helper.
- **Local MCP**: a command and arguments started by Sagi's desktop helper over stdio. Sagi keeps one process for each local connector and reuses it. It uses no shell, has a 15 second timeout for each request, and stops the full process group when the connector is removed, turned off, or changed, after a timeout, or after 10 idle minutes. Available on Mac and Linux.

Each connector tool joins Sagi's tools as `mcp_<server>_<tool>`. Every call shows a Yes card and is treated as an action that can change something, so automations cannot run it silently. Headers and environment variables stay on this computer and are not synced. Sync keeps the local headers and env of an existing connector and never imports them from a sync file; enter them on each computer.

## Sync

Sync merges these settings and chats across computers:

- `name`, `town`, `custom`, `notes`, `projects`, `tasks`, `skills`, `automations`, `connectors`, `track`, `daily`, `bills`, `apps`, `routines`
- saved chats

It never syncs mail accounts, lock codes, phone pairing, local model choices, AI engine settings (address, model, key) or connector headers/env.

Data is locked on this computer with WebCrypto: PBKDF2-SHA256 (600,000 rounds) makes an AES-GCM 256 key from your passphrase. Older files with fewer rounds still open. Sagi stores only the locked file. The passphrase is never stored and cannot be recovered.

Two ways to move the file:

1. **Sync folder**: Sagi writes `sagi-sync.enc` inside a folder in your home folder. Put that folder in iCloud Drive, Google Drive or Dropbox on your computers. This needs the desktop helper (Mac/Linux).
2. **Export and import**: on Mac and Linux, download the locked `.sagi.json` file and import it on the other computer. These buttons are in the Sync tab, which is hidden on Windows.

Merge rules: lists and chats keep the newer copy by `updatedAt` or chat time; notes merge as a set; tracker logs merge by day, and the newer day (by `updatedAt`) wins. Name, town and custom instructions use the last synced values to see which computer changed them. Tasks, routines, daily jobs, bills, apps, skills and automations set `updatedAt` when they change. Chat deletions use `set.dropped`. Deleting a note, task or skill on one computer can return from another in this version. Before writing the sync file, Sagi checks that it did not change since it was read; on a conflict it reads, merges and writes once more.

## Automations

Rules live in `set.automations`. Each rule can:

- Run at a set time: every day, weekdays, or one weekday.
- Run when Sagi starts (about 15 seconds after launch).
- Run every N minutes (5 to 1440) while Sagi is open.

Rules can be added, edited, paused, deleted or run now. Actions: ask Sagi a prompt, or run an installed prompt skill with inputs. Rules use Sagi's automatic mode: reading tools can run, but sending, deleting or changing anything still needs a Yes at the computer. Results are saved with the rule and appear as a chat.

A paired app with the `automate` scope can start a saved rule through Sagi Link with `runAutomation('name or id')`. It runs one installed rule and refuses a rule that is turned off. The run uses the same safety rules and does not use up the next scheduled time.

## Safety and limits

- The `/act` operations allow only the Sagi page origin. Link routes accept bearer tokens from paired apps and always send CORS headers without cookies.
- Link is off by default. Pairing codes expire after 5 minutes; tokens are saved in `link.json` with mode 0600, are compared in constant time and expire after 30 days without use (sliding). An app sees `online: true` only when a heartbeat arrived in the last 60 seconds. A job left unanswered for 15 seconds is offered to Sagi again, for example after a page reload.
- Desktop helper features (Link, helper `fetch`, remote MCP proxy, folder sync, local MCP) are in the Go helper for Mac and Linux. The Windows helper (`start.ps1` / `act/Act.cs`) does not have them: on Windows the Ecosystem hub hides Link, Connectors and Sync, and says they need the Mac or Linux app. Skills and Automations work in the browser.
- MCP tools and skills always show the normal Yes card. Do not install skills or connectors from people you do not trust.
- Mac helper binaries in `mac/` need a rebuild when helper Go code changes (see the release workflow).

## Files

- `www/core.js`: Sagi Core brain.
- `www/projects.js`: local Projects and chat export.
- `www/engine.js`: AI engine settings for local Ollama, an OpenAI-compatible engine, and the next-engine list.
- `www/ring.js`: Even R1 ring export import, auto import and the `ring_health` tool.
- `www/ecosystem.js`: Ecosystem hub and Link job handling.
- `www/skills.js`, `www/connectors.js`, `www/sync.js`, `www/automate.js`: the four modules.
- `www/sagi-sdk.js`: Link SDK for other apps.
- `helper/ecosystem.go`, `helper/mcp.go`: helper ops and Link API.
- Tests: `tests/projects.test.mjs`, `tests/skills.test.mjs`, `tests/connectors.test.mjs`, `tests/sync.test.mjs`, `tests/automate.test.mjs`, `tests/sdk.test.mjs`, `tests/ecosystem.test.mjs`, `tests/ring.test.mjs`.
