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
```

`pair()` shows the pairing code through `onCode(code)` and waits for the owner. It returns a ready client.

### Scopes

| Scope | Lets the app | Endpoint |
| --- | --- | --- |
| `read` | Read Sagi's state | `GET /status` |
| `ask` | Ask Sagi a question | `POST /ask`, then `GET /result?id=` |
| `remember` | Add a memory note | `POST /remember`, then `GET /result?id=` |
| `notify` | Show a desktop notice | `POST /notify` |

Pairing endpoints: `POST /pair {name, scopes}` and `GET /pair?id=`. All app calls use `Authorization: Bearer <token>`.

The Sagi page answers waiting jobs while Sagi is open. `ask` jobs use Sagi Core with memory, not computer tools. “Remember” notes pass the same checks as Core memory and refuse passwords and card numbers. Revoke any app in **Ecosystem → Link**.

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

## Connectors (MCP)

Connectors add tools from MCP servers:

- **Remote MCP**: a `https://` URL (Streamable HTTP, JSON or SSE replies, session header). The Sagi page connects directly, so the remote server must allow web connections (CORS).
- **Local MCP**: a command and arguments started by Sagi's desktop helper over stdio. Sagi keeps one process for each local connector and reuses it. It uses no shell, has a 15 second timeout for each request, and stops the full process group when the connector is removed, turned off, or changed, after a timeout, or after 10 idle minutes. Available on Mac and Linux.

Each connector tool joins Sagi's tools as `mcp_<server>_<tool>`. Every call shows a Yes card and is treated as an action that can change something, so automations cannot run it silently. Headers and environment variables stay on this computer and are not synced. Sync keeps the local headers and env of an existing connector and never imports them from a sync file; enter them on each computer.

## Sync

Sync merges these settings and chats across computers:

- `name`, `town`, `notes`, `tasks`, `skills`, `automations`, `connectors`, `track`, `daily`, `bills`, `apps`, `routines`
- saved chats

It never syncs mail accounts, lock codes, phone pairing, local model choices or connector headers/env.

Data is locked on this computer with WebCrypto: PBKDF2-SHA256 (150,000 rounds) makes an AES-GCM 256 key from your passphrase. Sagi stores only the locked file. The passphrase is never stored and cannot be recovered.

Two ways to move the file:

1. **Sync folder**: Sagi writes `sagi-sync.enc` inside a folder in your home folder. Put that folder in iCloud Drive, Google Drive or Dropbox on your computers. This needs the desktop helper (Mac/Linux).
2. **Export and import**: download the locked `.sagi.json` file and import it on the other computer. This works in any browser, including Windows.

Merge rules: lists and chats keep the newer copy by `updatedAt` or chat time; notes merge as a set; tracker logs merge by date. Tasks, routines, daily jobs, bills, apps, skills and automations set `updatedAt` when they change. Chat deletions use `set.dropped`. Deleting a note, task or skill on one computer can return from another in this version.

## Automations

Rules live in `set.automations`. Each rule can:

- Run at a set time: every day, weekdays, or one weekday.
- Run when Sagi starts (about 15 seconds after launch).
- Run every N minutes (5 to 1440) while Sagi is open.

Actions: ask Sagi a prompt, or run an installed prompt skill with inputs. Rules use Sagi's automatic mode: reading tools can run, but sending, deleting or changing anything still needs a Yes at the computer. Results are saved with the rule and appear as a chat.

## Safety and limits

- The `/act` operations allow only the Sagi page origin. Link routes accept bearer tokens from paired apps and always send CORS headers without cookies.
- Link is off by default. Pairing codes expire after 5 minutes; tokens are saved in `link.json` with mode 0600. An app sees `online: true` only when a heartbeat arrived in the last 60 seconds. A job left unanswered for 15 seconds is offered to Sagi again, for example after a page reload.
- Desktop helper features (Link, helper `fetch`, folder sync, local MCP) are in the Go helper for Mac and Linux. The Windows helper (`start.ps1` / `act/Act.cs`) does not have them; on Windows the Link tab shows the desktop helper message, remote MCP works only with CORS-enabled servers, and file Sync and Automations work in the browser.
- MCP tools and skills always show the normal Yes card. Do not install skills or connectors from people you do not trust.
- Mac helper binaries in `mac/` need a rebuild when helper Go code changes (see the release workflow).

## Files

- `www/core.js`: Sagi Core brain.
- `www/ecosystem.js`: Ecosystem hub and Link job handling.
- `www/skills.js`, `www/connectors.js`, `www/sync.js`, `www/automate.js`: the four modules.
- `www/sagi-sdk.js`: Link SDK for other apps.
- `helper/ecosystem.go`, `helper/mcp.go`: helper ops and Link API.
- Tests: `tests/skills.test.mjs`, `tests/connectors.test.mjs`, `tests/sync.test.mjs`, `tests/automate.test.mjs`, `tests/sdk.test.mjs`, `tests/ecosystem.test.mjs`.
