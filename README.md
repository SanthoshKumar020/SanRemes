<div align="center">

# SanRemes

**Your own team of AI bots, in a chat app — no subscription needed to start.**

SanRemes is a local-first app for running a company with a team of AI agents: you set the goal,
approve the team and the tools it may use, and stay in charge of what it can reach.

[**SanRemes on GitHub**](https://github.com/SanthoshKumar020/SanRemes) &nbsp;·&nbsp; [Quick start](#quick-start) &nbsp;·&nbsp; [Start a company](docs/company-first-run.md) &nbsp;·&nbsp; [Known limitations](docs/known-limitations.md) &nbsp;·&nbsp; [Changelog](CHANGELOG.md)

## Origin

SanRemes started as a fork of [OpenMausBot](https://github.com/milind-soni/OpenMausBot) by Milind Soni, open source under the [Apache License 2.0](LICENSE); upstream copyright and third-party attributions are kept in [NOTICE](NOTICE). It is now built by [Santo Square Automation](https://santo-square-automation.vercel.app) as the open-source edition: free model first (GitHub Copilot's free plan — sign in with GitHub in the app, no card — gets you started; a free Groq API key at [console.groq.com](https://console.groq.com) works too — no Claude, Codex or Grok subscription needed), no enterprise layer, Windows has the only published installer (unsigned — SmartScreen steps in Quick start); macOS and Linux run from source via the `install.sh` / `install.ps1` source install scripts, which are not packaged installers. The upstream names and mascot are trademarks of Supamaus Software Private Limited and are not used in this project's branding.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Electron](https://img.shields.io/badge/Electron-Windows%20installer%20%C2%B7%20macOS%2FLinux%20from%20source-2B2E3A?logo=electron&logoColor=9FEAF9)
![Agents](https://img.shields.io/badge/agents-Copilot%20%C2%B7%20Groq%20%C2%B7%20Claude%20%C2%B7%20Codex-d97757)
[![Release](https://img.shields.io/github/v/release/SanthoshKumar020/SanRemes?label=release&color=1084fe&cacheSeconds=300)](https://github.com/SanthoshKumar020/SanRemes/releases/latest)
![PRs](https://img.shields.io/badge/PRs-welcome-38d591)

<br>

<img src="docs/screenshots/hero.png" alt="SanRemes — a Telegram-style chat app where every chat is a real AI agent" width="900">

</div>

---

> ⚠️ **No affiliation with any cryptocurrency.** SanRemes has no token. Any coin using the SanRemes or SupaMaus name is not created, endorsed, or affiliated with this project or its maintainer. No tokens, payment, or allocation have been received from anyone, and no token will be endorsed.

## Why

One assistant in one box is the wrong shape for agents. SanRemes is a fork of OpenMausBot, an
independent, open-source project inspired by **Grok Bot** — it keeps the idea (AI as a *messaging app*:
a roster of bots you chat with, each with its own personality, memory of its thread, model, computer,
and apps) and rebuilds it open, local-first, and on the agents you already have:

- **Bring your own agents — or start free.** Bots run on GitHub Copilot's free plan by default (sign in
  with GitHub in the app, no card, no subscription), or on a free Groq API key (gpt-oss-120b,
  free tier, no card), or on the `claude`, `codex`, and `grok` CLIs installed on your
  own machine — your existing logins and subscriptions, no new accounts, no proxy in the middle. Point
  any engine at a custom CLI binary (a versioned build or wrapper) in **Settings → Engines**.
- **Local first.** One small harness server on `127.0.0.1` owns every agent process. Transcripts, keys, and
  events live in `~/.sanremes`, not a cloud.
- **Agents with hands.** Each bot can use a cloud Linux desktop, an isolated Local VM, or—where the platform
  safety boundary is currently certified—your own computer. For connected apps, the free path comes first:
  official MCP servers and direct OAuth sign-in where a provider offers them (see
  [docs/free-mcp-servers.md](docs/free-mcp-servers.md)). Composio is an optional extra you enable with your
  own project key (see [docs/composio.md](docs/composio.md)), and the self-hosted Connector Hub is an
  advanced option (see [docs/connector-hub.md](docs/connector-hub.md)). Host control is
  available on macOS and Ubuntu Xorg after explicit opt-in. Ubuntu Wayland host control remains disabled while
  issue #345 is resolved.

## The open-source alternative to Grok Bot, Muse, dots and Cue

Four closed personal-agent products shipped in seven weeks of 2026, and each one keeps the model, the
computer and your data on its maker's side of the line. SanRemes is the open-source version of that
shape: a team of agents in a chat app, each with its own model, its own computer and its own connected
apps, running on your machine under Apache 2.0. If you searched for an *open Muse*, *open dots*, an
*open-source Grok Bot*, an *open Instinct* or an *open Cue*, this is the repository.

| Looking for | What it is | How SanRemes differs | Read more |
| --- | --- | --- | --- |
| **Open source Grok Bot** | xAI's roster of bots on one shared cloud computer, Grok only, from a SuperGrok or Cursor plan | Same roster shape; any model per bot; your own machine; approval cards | Grok Bot vs SanRemes |
| **Open Muse** | Meta's single personal agent in a Meta cloud VM, US and Canada only | A team instead of one agent; runs anywhere; data in `~/.sanremes` | Meta Muse alternative |
| **Open dots** | OpenAI's always-on agent inside ChatGPT, GPT only, Pro and Business Premium plans | Several agents; your Claude, ChatGPT or Grok login; no plan required | OpenAI dots alternative |
| **Open Cue** | Manus's invite-only agents with their own phone, email and wallet | No invite; OAuth instead of passwords; open source | Cue by Manus alternative |
| **Open Instinct** | Spear Street's invite-only agent that holds your passwords on a cloud computer | Ask for approval when you want it; signs in over OAuth; your machine | Instinct AI alternative |

All five side by side: Muse vs Grok Bot vs Dots vs Cue,
and a decision guide in five questions: Which AI agent should I use?

## Features

<table>
<tr>
<td width="50%" valign="top">

### 🧠 Pick a brain per bot

A model picker with a provider rail — Claude and Codex models side by side, defaults marked, unavailable
providers dimmed with the reason. Switch a bot's model mid-conversation.

<img src="docs/screenshots/model-picker.png" alt="Model picker with provider rail" width="100%">

</td>
<td width="50%" valign="top">

### 🖥️ Every bot gets a computer

Open the Computer panel and the bot's cloud desktop spins up on its own — live screen preview while it
works, "Open desktop" to take over in your browser, or point the bot at *this Mac* instead.

<img src="docs/screenshots/computer-panel.png" alt="Computer panel with live screen preview" width="100%">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🙋 Bots ask before they act

Shell commands, file edits, and questions surface as inline cards — Allow / Deny / answer in chat. A
permission broker turns every risky action into a decision you make, for cloud and local computers alike.

<img src="docs/screenshots/approval-card.png" alt="Approval and question cards in chat" width="100%">

</td>
<td width="50%" valign="top">

### 🔌 Connected apps

Connect the apps a bot actually needs — free first. Official MCP servers and direct OAuth sign-in cover
services such as GitHub, Notion and Google Workspace where the provider offers them
([docs/free-mcp-servers.md](docs/free-mcp-servers.md)). Composio is optional, with your own project key,
for apps such as Gmail, Slack, GitHub, Notion and Linear ([docs/composio.md](docs/composio.md)); the
self-hosted Connector Hub is there for advanced setups ([docs/connector-hub.md](docs/connector-hub.md)).
You choose which bots may use each connection. Some tools are limited, experimental or broken —
the per-tool list for every company-pack tool is the
[connector matrix](docs/connector-matrix.md); see also
[Known limitations](docs/known-limitations.md).

**Telegram (experimental):** Settings → Connected apps → Telegram → Enable, scan the QR code,
tap Start — then check status, companies and what needs you from Telegram, with pings when
SanRemes needs you. No bot to create and no token to paste; a hosted relay holds the bot token.
Not live-tested yet — see [docs/telegram-bridge.md](docs/telegram-bridge.md).

**Growth engine (experimental):** a separate cron-driven service
(`growth-service/`, deploy it on Vercel) drafts a daily reel/content post,
claim-checks it, and queues it in Company Overview → Growth for your approval;
approved drafts export ready for Buffer. It never posts, sends or pays by
itself — see [docs/growth-engine.md](docs/growth-engine.md).

<img src="docs/screenshots/connected-apps-own-key.png" alt="Connected apps panel: connecting apps through Composio needs your own Composio project key first" width="100%">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🗂 Manage bots like chats

Right-click any bot: pin, mark unread, edit profile, duplicate, copy conversation ID, hide, delete. It's a
messaging app — your agents behave like contacts.

<img src="docs/screenshots/context-menu.png" alt="Bot context menu" width="100%">

</td>
<td width="50%" valign="top">

### 🔑 Keys stored locally

Paste credentials in App Settings — they persist locally and the provider fleet hot-reloads. A saved key enables only that provider; connected apps still connect per tool (see the connector matrix above).
Secrets are write-only: the UI only ever sees "configured" flags.

<img src="docs/screenshots/app-settings.png" alt="App-level settings with API keys" width="100%">

</td>
</tr>
</table>

### #️⃣ Channels for every context

Keep Work, Personal, and each project in separate channels without cloning your bots. Every channel has
its own transcript, shared instructions, working folder, responder rules, and editable bot roster. File a
channel and its bots under a named context, then rename it or change its members whenever the team changes.

### ⚡ Fast decisions with Jev

Add a Cloudflare Workers AI token with its account ID, a TypeSafe Jev key, or an OpenRouter key and model, in **Settings › AI › Routing and extraction** and rooms set to **Auto** pick the bot
that fits each un-mentioned message in a few hundred milliseconds, falling back to the room's lead whenever the decision model is off or unsure.
See [docs/decision-model.md](docs/decision-model.md).

### 📦 Install a complete team from one Markdown file

Browse outcome-driven teams in the [SanRemes teams repository](https://github.com/SanthoshKumar020/sanremes-teams), then choose **Add to SanRemes**. The app
opens a review screen before creating the bots, Chief of Staff, channels, playbooks, connector checklist,
and suggested routines. You can also import the same `.md` file from disk or paste its public GitHub URL
in **Teams → Import**.

The format stays portable: SanRemes reads the structured YAML frontmatter for a reliable one-click
install, while Grok, Claude, ChatGPT, and people can follow the ordinary Markdown playbook. Connections
remain off until you approve them, routines arrive paused, and packages never carry credentials,
conversations, permissions, memory, or computer access. Browse the
[open-source playbook repository](https://github.com/SanthoshKumar020/sanremes-teams) or read its
[portable format](https://github.com/SanthoshKumar020/sanremes-teams/blob/main/FORMAT.md).

### 🤝 Share a bot or a department

Ask a bot to share itself ("publish yourself to GitHub"), or open a department's **…** menu and choose **Share**. You
get one card: the bots, their instructions, skills and pictures, group chats, routines (paused), the Chief of Staff and
the apps they use, by name. Chats, memory, keys and connection addresses never go in. **Publish** sends it to the
community repository on GitHub and gives you a link; **Save folder…** keeps it on your computer. Anyone adds it with
**+ → Import…** and a link or a folder. See [docs/team-sharing.md](docs/team-sharing.md).
Desktops connected to an organization also get the packages its Admin shares in **Templates**, added with one click,
skills switched on. See [docs/org-library.md](docs/org-library.md).

### 🎧 Bots that talk back

Press the speaker on any reply, or switch a bot to read its answers out as they land — so you can listen
to what ran overnight while you make breakfast. Hit **call** and it's a conversation: it hears you, tells
you what it's doing while it works, and asks for approvals out loud.

Choose Fish Audio, Grok (xAI), built-in system voices, or a local Chatterbox server in an agent profile. Paste a
cloud key once when needed, pick a voice, and every bot can talk. Reading replies aloud is free on this computer's
built-in voices and needs no key at all.
Give a bot its own voice and a channel stops sounding like one person.

For Grok, save your xAI API key in **Settings → Connections**, then choose **Grok (xAI)**
and a voice under the bot’s **Voice & alerts**. It reuses that host-side key and returns MP3
audio for spoken replies and calls. Language is detected automatically from the reply text;
quality varies outside xAI’s [officially supported languages](https://docs.x.ai/developers/model-capabilities/audio/text-to-speech).
This adds speech synthesis to the existing call flow; microphone transcription remains unchanged.

**Also in the box:** streaming replies with tool-run activity chips · dictation from the
composer mic (on-device Apple speech recognition on macOS, Fish Audio speech-to-text on Windows and Linux, in the desktop app) · SanRemes cursor mascots with role-aware
expressions · screenshots of the bot's work folded into the transcript.

## Use cases

27 real use cases, grouped by who you are — each with what it does, how to
start it, and an honest status (**Live**, **Beta** = shipped but not
live-tested end to end, or **Template** = a starting point that does nothing
until you add and configure it). The full list, including what SanRemes is
*not* for, is in [docs/USE_CASES.md](docs/USE_CASES.md).

- **Solo founder** — start a company from a goal and a pack, run an
  approval-gated bot team, schedule recurring work, queue growth drafts for
  approval, review bounded self-improvement proposals, check in from
  Telegram or your phone, and use Freefall voice-and-screen control.
- **Small business** — small-business and data packs (invoicing, social,
  bookkeeping, support drafting), customer replies you approve before they
  send, and shareable department templates.
- **Freelancer** — one channel per client, a marketing team pack, the free
  offline local model to start, and voice readback of overnight work.
- **Developer** — a software company pack, the VS Code extension, MCP
  orchestration from other clients, the headless CLI for scripts and CI,
  your own MCP servers and engines, a computer per bot, and self-hosting.
- **Student** — the student pack (resume, study plan, research,
  applications), study routines and check-backs, a no-card free start, and
  322 bot templates in the directory.

Honest limits, up front: the directory's 322 entries are templates, not live
bots; connectors are per-tool and not live-tested (see the
[connector matrix](docs/connector-matrix.md)); the free local SanRemes LLM
is a tiny specialist, not a ChatGPT replacement; self-improvement is bounded
and approval-gated — not AGI, not true RSI; and the Windows installer is
unsigned, with macOS and Ubuntu running from source.

## Powered By

<div align="center">

![Claude](https://img.shields.io/badge/Claude-d97757?logo=claude&logoColor=white)
![Codex](https://img.shields.io/badge/Codex-000000)
![Grok](https://img.shields.io/badge/Grok%20CLI-000000?logo=x&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-2B2E3A?logo=electron&logoColor=9FEAF9)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-0F172A?logo=tailwindcss&logoColor=38BDF8)
![Cua](https://img.shields.io/badge/Cua%20Driver-1f2937)
![Fish Audio](https://img.shields.io/badge/Fish%20Audio-2563eb)
![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-ea4aaa)

</div>

| Service | Purpose |
|---|---|
| **Claude · Codex · Grok** | The agents behind every bot, run through their local CLIs |
| **Electron** | Desktop shells for macOS, Windows, and Ubuntu |
| **React + Vite + Tailwind CSS** | The chat app UI and its build |
| **MCP servers** | Connected apps, free first — official provider servers with direct OAuth where available |
| **Composio** (optional, your own key) | Connected apps for the curated slugs SanRemes lists (Gmail, Slack, GitHub, Notion, Linear, …) when you choose to enable it — per-tool status in [docs/connector-matrix.md](docs/connector-matrix.md), not live-tested |
| **Cua Driver** | Native computer use on your own machine |
| **Fish Audio** | Hosted voices for bots that talk back |
| **GitHub Sponsors** | One-time and monthly project support |
| **Open Bot Avatar** ([github.com/DominikScholz/open-bot-avatar](https://github.com/DominikScholz/open-bot-avatar)) | The avatar engine and many of the bot avatars, by Dominik Scholz |

## How it works

Two processes. The app holds no transports of its own — it sends typed commands over HTTP and folds one SSE
event stream into state. The harness server owns every agent process and normalizes each provider's native
protocol into one canonical runtime event stream (logged per-thread as NDJSON).

```mermaid
flowchart LR
    subgraph app ["App — React + Tailwind (5199)"]
        UI[Chat UI · model picker · computer panel]
    end
    subgraph server ["Harness server (127.0.0.1:8799)"]
        REG[Driver registry] --> BUS[Event bus → SSE]
        BROKER[Permission broker]
    end
    subgraph agents ["Agents on your computer"]
        CL[claude CLI]
        CX[codex CLI]
        GR[grok CLI]
    end
    UI -- "HTTP commands" --> server
    BUS -- "one SSE stream" --> UI
    REG --> CL & CX & GR
    CL & CX & GR -- "permission requests" --> BROKER
    server -- "Boat API" --> BOAT[("Cloud computer<br/>boat.dev")]
    server -- "free MCP / direct OAuth; optional Composio (own key)" --> APPS[("Gmail · Slack · GitHub · …")]
```

| Layer | Where | What it does |
|---|---|---|
| Drivers | `server/drivers/` | One per provider: Claude, Codex, and Grok Build over their local CLIs (stream-JSON / JSON-RPC / ACP), plus a cloud-computer agent. Unknown drivers degrade to "unavailable", never crash the fleet. |
| Harness | `server/harness/` | Registry (configs → live instances) and the fan-in event bus every client folds. |
| API | `server/index.ts` | Bots, turns, approvals, model catalog, computer lifecycle, connectors, config — HTTP + SSE. |
| Voice | `server/tts/` | Fish Audio, Grok (xAI), built-in system voices, or local Chatterbox. Cloud keys stay on the harness; markdown is rewritten into something worth hearing before it is spoken. |
| App | `src/` | The chat shell. Server-backed store, one reducer, zero client-side transports. |
| Desktop | `electron/` | macOS, Windows, and Ubuntu shells with an embedded harness and platform capabilities; Apple speech stays macOS-only, Ubuntu Xorg has opt-in local control, and Wayland remains fail-closed. |

### Orchestrate SanRemes over MCP

SanRemes ships a stdio MCP server for external clients such as Claude Desktop and Cursor. It exposes a
deliberately bounded team control plane: inspect bots and channels, read/search compact transcript pages,
create and configure bots/channels/tasks, send work, wait for completion, switch models, and interrupt turns.
It does **not** expose approval grants, deletion, arbitrary settings, credentials, or computer lifecycle.

See [MCP server setup and tool reference](docs/mcp-server.md).

### Run it from scripts and CI

The `sanremes` command drives a running workspace without a screen: set a
team up from a file, give a bot one job, wait until it and every teammate it
asked are done, and export what they made. One JSON document with `--json`,
and exit codes a script can branch on.

```sh
sanremes team apply team.yaml
sanremes run "Room Lead" "Rehearse the launch of https://example.com" --export ./out
```

See [Run SanRemes from scripts and CI](docs/headless-cli.md).

## Quick start

| Platform | Get it |
| --- | --- |
| Windows x64 | [Download SanRemes 1.5.0](https://github.com/SanthoshKumar020/SanRemes/releases/download/v1.5.0/SanRemes-1.5.0-setup.exe) — one-click install, no Node or terminals needed. The build is unsigned, so Windows SmartScreen will ask you to confirm it — see the steps right below this table. |
| macOS | Run from source with the source install script below, or the manual steps after it. No DMG or other installer is published yet — do not download one from anywhere else. |
| Ubuntu 24.04 x64 | Run from source with the source install script below, or the manual steps after it. No `.deb`, AppImage or other installer is published yet; Linux packaging is experimental (`.github/workflows/package-linux.yml` builds an artifact but publishes no release asset). |

**Windows SmartScreen, step by step.** The installer is not code-signed yet, so Windows shows
"Windows protected your PC" / "Unknown publisher" the first time you run it. That warning is
expected for this build — but only continue if the file is the one you just downloaded from the
official SanRemes GitHub releases page (the link in the table above):

1. Double-click the downloaded `SanRemes-…-setup.exe`.
2. On the SmartScreen dialog, choose **More info**.
3. Choose **Run anyway**.
4. The per-user installer then runs as normal; no admin rights are needed.

If you got the file from anywhere other than the official releases page, stop and re-download
it from there instead of running it.

**Source install script (macOS/Linux/WSL and Windows; not a packaged installer):**

```sh
# macOS, Linux, or WSL
curl -fsSL https://raw.githubusercontent.com/SanthoshKumar020/SanRemes/main/install.sh | bash
```

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/SanthoshKumar020/SanRemes/main/install.ps1 | iex
```

The installer checks for Node 24+ and pnpm, installs dependencies, and starts the desktop app.
On first run it offers GitHub Copilot first — sign in with GitHub in the app (free plan, no card).
A free Groq API key works too — get one at
[console.groq.com](https://console.groq.com) (free tier, no card). No Claude, Codex or Grok
subscription is needed.

**From source (manual):**

```sh
git clone https://github.com/SanthoshKumar020/SanRemes && cd SanRemes
pnpm install

pnpm dev:all      # server → 127.0.0.1:8799, app → http://127.0.0.1:5199, Electron shell
```

The three parts also run separately, each in its own terminal:

```sh
pnpm dev:server    # harness server → 127.0.0.1:8799
pnpm dev           # app → http://127.0.0.1:5199
pnpm dev:desktop   # Electron shell; keep the two commands above running
```

Requirements: **macOS, Windows, or Ubuntu 24.04 x64**, **Node 24+**, **pnpm**, and GitHub Copilot
(free plan — sign in with GitHub in the app), a free Groq API key, or at least one agent CLI ([`claude`](https://claude.com/claude-code),
[`codex`](https://github.com/openai/codex), or [`grok`](https://x.ai/cli)) installed and logged in.
They appear in the model picker automatically.

Package the desktop application:

```sh
pnpm package:mac      # macOS: DMG + ZIP; requires Swift/Xcode tools
pnpm package:win      # Windows: installer + ZIP
pnpm package:linux    # Linux x64: .deb + .rpm + AppImage + verified CUA runtime
```

### Desktop capability status

| Capability | macOS | Windows x64 | Ubuntu 24.04 Xorg | Ubuntu 24.04 Wayland |
|---|---|---|---|---|
| Packaged app, embedded harness, local agent CLIs | From source (no published DMG) | Supported (unsigned installer) | Beta, from source | Beta, from source |
| Connected apps (free MCP / direct OAuth; optional Composio with your own key) and Boat/cloud computers | Supported | Supported | Beta | Beta |
| Explicit preview-only local screen capture | Supported | Unavailable | Beta | Beta |
| Bot control of this computer | Supported | Supported | Beta, explicit opt-in | Disabled: Wayland safety gate (Omarchy with Cua's Hyprland plugin: experimental) |
| Native on-device dictation | Supported | Unavailable | Planned | Planned |
| Dictation and Take turns calls through Fish Audio (needs a Fish Audio key) | Not used, on-device instead | Supported | Supported | Supported |

On Windows, choose **This computer** to let a bot control the local desktop. The packaged app includes its own
CUA driver and SDK; a separate Cua installation is not required. Local bot control is available even though the
preview-only screen capture above is unavailable. See [Computer use & browser use](docs/computer-use-integration.md).

The Linux preview is user-initiated and never enables local bot control or Auto routing. On Xorg, the reviewed Cua
Driver 0.41.3 runtime starts only after explicit opt-in and without its full-screen cursor overlay. On Wayland the
app never starts it and clears legacy opt-ins while that real-seat safety gate remains unresolved. Chat, preview,
Cloud, and Local VM remain available on both sessions. See the [Ubuntu Desktop guide](docs/linux-desktop.md) and tracking
issues [#29](https://github.com/milind-soni/OpenMausBot/issues/29),
[#345](https://github.com/milind-soni/OpenMausBot/issues/345), and
[#113](https://github.com/milind-soni/OpenMausBot/issues/113).

The Linux packager downloads only the tag-pinned upstream archive during the build, verifies its size, SHA-256,
complete member allowlist, and inner executable hashes, then packages only the CLI and cursor-theme sidecar. The
installed app never downloads or self-updates native automation code. Cua's MIT notice, Inter's SIL OFL, a generated
third-party license report, and a CycloneDX inventory ship with the runtime. See
[`third_party/cua-driver/`](third_party/cua-driver/) for the reviewed provenance record.

These credentials are optional — local chat works without them. Paste a key once in **App Settings** (gear
in the sidebar footer) when you want to enable its integration:

| Credential | What it enables | Where to get it |
|---|---|---|
| Composio project key (`ak_…`, optional) | Only if you choose Composio: connect Gmail, GitHub, Slack, Notion, and other apps to your bots with your own key. The free MCP / direct OAuth path needs no Composio key — see [docs/free-mcp-servers.md](docs/free-mcp-servers.md) | [SanRemes Composio setup](docs/composio.md) |
| Boat API key | Give bots an isolated remote Linux computer with a desktop and terminal | [Boat API key guide](https://docs.boat.dev/api-keys) |
| Fish Audio key | Read replies aloud with Fish Audio voices, and call your bots | [Fish Audio API keys](https://fish.audio/app/api-keys/) |

Composio and Boat are third-party services with their own accounts and terms. Boat is a paid service after
its trial, and using a cloud computer may incur charges.

```sh
pnpm typecheck     # app + server
pnpm test          # unit, driver, API, and desktop capability tests
pnpm build         # typecheck + production build
pnpm check:electron # syntax-check Electron main/preload files
pnpm package:win   # Windows installer + zip → release/
pnpm package:linux # Linux x64 .deb + .rpm + AppImage → release/
```

### Triggers: schedules and webhooks

A trigger is "when something happens, a bot does something". Tell a bot "every weekday at 9, send me a summary
of my inbox" or "whenever our form calls, draft a reply" and it sets the trigger up in that turn with
its `trigger` tool (no confirmation; the chat shows a live card with Edit, Pause and Undo). **Triggers**, first in
the sidebar, lists every schedule and webhook, with a calendar and the run history. Bots manage them with
`trigger_info` (list, app events), `trigger` (create, update, pause, resume, run now) and `delete_trigger`; a webhook a bot makes never shows the bot its secret:
the person copies the link from the card or the Triggers page.

Schedules (routines) can run once, on selected weekdays, or every 5–1,440 minutes, using either a bot's configured
model/computer or the Cloud VM runner. Interval schedules stay aligned to their chosen start time and skip
an occurrence when the previous run is still active, so slow work cannot build an unbounded queue. A
separate optional Advanced run limit can safely stop stuck work; no timeout is imposed unless one is chosen.
The existing duration field remains calendar/display metadata. Webhook triggers are independent from schedules
but reuse the same queued task executor and calendar
receipts.

**App events** start a bot when something happens in a connected app ("whenever I get an email from Acme, draft
a reply"). The bot finds the app's events with `trigger_info` (`action: "events"`) and calls `trigger` with
`action: "create"` and `when: "app_event"`; the person can also choose **New → Set it up yourself → When something happens in an app**.
Where a managed connected-apps service is configured (none is built in — see
[docs/composio.md](docs/composio.md)), Composio sends each event to that service, which queues it; the app
collects the queue with a long poll, so a desktop needs no public address and events wait while it is
closed. Gmail is checked every 15 minutes; Slack, GitHub and other push apps arrive at once. A desktop
keeps up to 500 events a day and a paid Cloud 2,000; what is skipped shows on the automation. App events
are a Composio-path feature, not part of the free MCP path, and a server using its own Composio key
cannot watch apps yet. Details: [docs/composio.md](docs/composio.md#app-events).

SanRemes starts a webhook-only receiver on `127.0.0.1:8800` by default (or one port above `SANREMES_PORT`).
Set `SANREMES_WEBHOOK_PORT` to choose another port. A webhook secret is shown once when the trigger is created
or rotated. Bearer authentication is recommended so the secret stays out of request URLs and most access
logs; a single capability URL remains available for senders that cannot configure headers. The receiver
exposes only `/health` and secret `/hooks/...` endpoints; it never exposes the app's broader API.
SanRemes must remain running to accept a delivery. For public internet delivery, proxy only this
dedicated receiver through a hosted relay or a tool such as Tailscale Funnel.

## Stable vs experimental, and which version to run

**Current stable release: SanRemes 1.4.1** (the Windows installer in
[Quick start](#quick-start); macOS and Ubuntu run the same version from source). Run the latest
stable release unless you are deliberately testing a pre-release build — experimental features
below ship inside the stable release but are labelled experimental because they are not yet
live-tested end to end, not because they need a different download. There is one story here, not
two products: **start a company, approve its team and tools, meet the team, and work the first
milestone** ([docs/company-first-run.md](docs/company-first-run.md)). Everything else — channels,
triggers, voice, the bot directory — supports that loop.

| Label | What it means | Examples today |
| --- | --- | --- |
| **Stable** | The core loop in the current release: install, start a company from a pack, approve the team and its tools, chat, approvals, Needs you, results. Still early and being hardened — see Known limitations — but this is the path new users should take. | Company packs and first run, Company Overview, team meeting, per-role tool grants |
| **Experimental** | Shipped in the release and usable, but **not live-tested end to end against real accounts yet**. Expect rough edges; a dated live-test result is what removes this label, not a deploy. | Telegram bridge (scan-to-link via hosted relay), growth engine, bounded self-improvement (RSI) service, Linux packaging, connector rows marked Experimental/Broken in the [connector matrix](docs/connector-matrix.md) |

Connector statuses (Working / Limited / Experimental / Broken) are per tool and come from reading
the code paths — a "Working" connector is a complete code path, not a live-tested guarantee, until
the [P0 live test](docs/p0-live-test.md) or the fuller
[connector live test](docs/connector-live-test.md) records a dated pass for that tool and path.
Operators deploying the optional hosted pieces (Telegram relay, RSI service, growth service) follow
[docs/OPERATOR.md](docs/OPERATOR.md); normal users never deploy anything or handle a hosting token.

## Known limitations

SanRemes is early, and some parts are still being hardened — first-run setup included. In short:
connected-app coverage varies by provider (some tools are limited, gated, experimental or broken, and a few need
extra setup such as your own OAuth app or a Composio key — the per-tool list is
[docs/connector-matrix.md](docs/connector-matrix.md)), Windows is the only platform with a published
installer (macOS and Ubuntu run from source), and the directory's **322 bot templates** are starting
points you add and configure — not 322 live bots already running for you, and nothing runs or
touches your accounts until you add a template and grant it tools. The full, honest list is in
[docs/known-limitations.md](docs/known-limitations.md). New here? The primary path is
[Start a company](docs/company-first-run.md): goal → pack → proposal → connect the required tools →
meet the team → first milestone. Putting it in front of first users, or verifying a connector against
a real account? See the [soft-launch checklist](docs/soft-launch-checklist.md), the
[P0 live test](docs/p0-live-test.md), and the [connector live test](docs/connector-live-test.md).

## Status

Early but real — the loop works end to end: message → agent → streamed reply → tools → approvals →
computer use. Windows has a released installer; macOS and Ubuntu 24.04 x64 run from source (see the table in
Quick start), with the capability limits above. Rough edges to expect: hosted/mobile connectivity is still being built, and webhook
triggers currently use the local receiver rather than an always-on hosted relay.
Hosted voice needs a Fish Audio or xAI key; built-in system voices and local Chatterbox voices need no cloud key. Reading replies aloud is free on this computer's built-in voices. Take-turns calls and the composer mic listen on-device on macOS and through Fish Audio speech-to-text on Windows and Linux (the same Fish Audio key as voices). See [`docs/voice-mode.md`](docs/voice-mode.md) for the design and the known gaps.

Contributions welcome — the driver SPI in [`server/contracts.ts`](server/contracts.ts) is deliberately
small; adding a provider is one file in [`server/drivers/`](server/drivers/) plus a one-line registration.
No code needed at all for your own engines: any ACP-speaking CLI or OpenAI-compatible endpoint
plugs in through config — see [`docs/custom-engines.md`](docs/custom-engines.md).
Users can add their own MCP tool servers with zero code via [`docs/custom-mcp-servers.md`](docs/custom-mcp-servers.md).
For configuration switches, defaults and model-call implications, see [Feature switches](docs/feature-flags.md).
To run bots on OpenRouter, Fireworks AI, DeepSeek, Cline or your own OpenAI- or Anthropic-compatible provider,
see [Other model providers](apps/docs/content/docs/providers/model-providers.mdx).

## Privacy

Usage analytics are optional and anonymous: product events and a once-a-day count of what is set up, never keys,
names, addresses or conversations. Turn them off in Settings → General → Usage analytics;
[`docs/analytics.md`](docs/analytics.md) lists every event and property.

## Support the project

SanRemes is free and open source under the Apache License 2.0. If it does real work for you, you can support its development through [GitHub Sponsors](https://github.com/sponsors/SanthoshKumar020).

## Run from a terminal or on a server

This fork is not published to npm yet, so run it from a checkout. With Node 24 or newer:

```sh
git clone https://github.com/SanthoshKumar020/SanRemes && cd SanRemes
pnpm install
pnpm sanremes
```

First launch guides you with arrow-key choices: choose AI access, sign in or paste a hidden
API key, and choose a model. Next time, the same command reuses your
saved setup and opens SanRemes on this computer. Keep the terminal open; Ctrl-C stops
the server, not your saved work. Use `--no-open` to skip opening the browser.

Remote access is optional. Choose an explicitly
approved managed public HTTPS endpoint protected by pairing, an existing
Tailscale connection, or your own HTTPS reverse proxy. A phone pairs in its
browser: scan the QR with its camera or paste the pairing link. A phone
cannot use a localhost link. `--local` ignores saved remote access for one launch;
`--no-pair` suppresses pairing invitations but does not disable a saved
remote connection.

The web UI can also be installed from Safari or Chrome as a standalone phone
app. See [Install the phone web app](docs/phone-web-app.md) for Home Screen
installation and pairing.

Run `pnpm sanremes setup` to reconfigure without resetting bots or conversations;
the saved model default applies only to new bots. Native setup confirms provider
sign-in; API setup asks before a potentially billable test message. API keys
from `pnpm sanremes setup` and the server are saved as plaintext, not encrypted,
in private `config.json` (`0600` on Unix). The packaged desktop app keeps your
AI provider and service keys encrypted through the operating system instead;
its `config.json` still holds OpenCode provider keys, keys given to one engine,
and MCP header values in plaintext (a key a bot set from a secret card is kept
in the Vault, and `config.json` holds only a pointer to it).
See the [short setup guide](docs/cli-onboarding.md) for account differences,
remote-access choices, credential storage, and cancellation.

For a server on a VPS or an always-on computer, run `pnpm sanremes serve`
with one way in: `--public-url` behind your own cloudflared, Caddy or nginx,
`--domain` for a certificate on your own domain, `--tailscale` for your
tailnet, `--lan` for this network only, or `--tunnel` (after
`pnpm sanremes account login`) for a free SanRemes web address. It prints one
pairing link; paste it into the desktop app under **＋ → Connect to a
server**. The short path for each install method (source, Docker, a service) is
at the top of [docs/self-hosting.md](docs/self-hosting.md); a server from
scratch is [docs/deploy-vps.md](docs/deploy-vps.md).

## License

[Apache License 2.0](LICENSE). © 2026 Milind Soni and SanRemes contributors (upstream);
this fork has no `enterprise/` folder — upstream's enterprise layer was removed, so what
remains is the open-source edition. Details, including how contributions are signed off, are
in [LICENSING.md](LICENSING.md).

Packaged Cua Driver components retain their upstream MIT, SIL OFL 1.1, MPL-2.0, and other dependency terms;
the corresponding notices, license texts, source locations, and SBOM are in
[`third_party/cua-driver/`](third_party/cua-driver/) and ship beside the native runtime.

The bot avatar engine and avatar designs come from
[Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar), Copyright (c) 2026 Dominik Scholz,
used under the MIT License; its license and our changes are in
[`packages/phone-protocol/src/open-bot-avatar/`](packages/phone-protocol/src/open-bot-avatar/).

SanRemes is a fork of OpenMausBot, an independent, open-source project inspired by Grok Bot. It is
not affiliated with, endorsed by, or associated with xAI; "Grok" is a trademark
of its respective owner.
