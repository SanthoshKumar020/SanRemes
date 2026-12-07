# Phone as a control deck

PhoneBox turns a spare Android phone into an always-on desk panel for a
computer. It is a separate open-source project, not part of SanRemes, and it
runs next to SanRemes on the same laptop. This page explains what it is, how
it fits with SanRemes, and how to set it up on a Windows laptop with an
Android phone.

PhoneBox is MIT-licensed software by Ersin KOÇ, at
<https://github.com/ersinkoc/phonebox>. It has no account, no cloud service
and no telemetry of its own.

## What PhoneBox is

Two parts work together:

- A small desktop agent that runs on the computer (Windows, Linux or macOS).
  On Windows it is a tray app with a settings page in the browser at
  `http://127.0.0.1:8765`.
- A full-screen Android app on the phone (Android 5.0 or later; Android 6 or
  later recommended). The app is not in any app store; it comes only from
  PhoneBox's releases.

The panel is built in a browser-based visual editor: 140 widgets and 30
templates, several pages on a 12 × 6 grid, with a live preview. The phone
connects to the agent over USB or over paired Wi-Fi, and the two fall back to
each other when both are set up.

What the panel can show, from PhoneBox's own documentation:

- PC monitoring: CPU, GPU, RAM, disks, network and ping, with charts and
  process controls.
- AI coding: Claude, Codex and Antigravity quotas, reset times and burn-rate
  forecasts; local Claude Code, Codex and OpenCode sessions (native and
  inside WSL); GitHub reviews and CI status.
- Touch controls: app and URL shortcuts, key combinations and macros,
  application audio, microphone, media, OBS and system controls.
- Everyday widgets: Now Playing, internet radio, clocks, weather, calendars,
  notes, checklists, pomodoro and timers.
- Automation: webhook values and notifications, Home Assistant controls and
  rules that react to activity on the computer.

## How it fits with SanRemes

SanRemes already has its own phone client, the companion web app
(`public/companion/`, documented in [Bot API](bot-api.md)). The two do
different jobs:

| | SanRemes companion | PhoneBox |
|---|---|---|
| What it is | A web page served by the SanRemes server, opened in the phone's browser | A separate Android app with its own desktop agent |
| What it does | Chat with a bot, see running threads, see a thread waiting on an approval | An always-on desk panel: PC stats, AI session quotas, music and touch controls |
| Approvals | Shows a thread stopped at an approval, and says to answer it in the SanRemes app | Cannot answer SanRemes approvals |

The approval line matters. PhoneBox can answer permission prompts from
Claude Code, Codex and OpenCode sessions running on the computer — those are
the coding tools' own prompts, handled by hooks PhoneBox installs into their
settings (see "Permission prompts" below). SanRemes approvals are different:
nothing outside the SanRemes app can answer one. The Bot API returns
`needs_approval` for a thread stopped at an approval, and the person answers
it in the app; a later read returns the reply. The companion app states the
same rule: "Approvals can't be given from outside."

So the split is: PhoneBox is the desk panel you glance at and tap for PC and
coding-session things; the companion (or the desktop app) is where you talk
to bots and answer SanRemes approvals.

## The hook that exists today

SanRemes already exposes a local, pollable status endpoint a panel could
read. It is the Bot API, documented in [Bot API](bot-api.md) and implemented
in `server/bot-api-host.ts`:

- `POST /hooks/api/bots/<botId>/messages` with a bearer key starts a turn
  (or continues a thread) and answers `200` with a reply, or `202` with
  `{"thread": "<id>", "status": "working"}`.
- `GET /hooks/api/bots/<botId>/messages?thread=<id>` with the same key reads
  that thread's state: `working`, `needs_approval`, or the reply. The
  companion polls this endpoint every 2 seconds (`POLL_MS = 2000` in
  `public/companion/app.js`).

Rules that come with it:

- The Bot API is off by default, per bot. Turn it on in the bot's Bot API
  card; the card shows the address and a key, shown once and kept hashed.
- A key is per bot and acts like a password for what that bot can read.
  Ten calls a minute per key.
- There is no endpoint that lists bots or threads, and no endpoint that
  answers an approval. A thread stopped at an approval stays stopped until
  the person answers it in the app.
- A call runs confined and in Ask, with none of the bot's saved allowances
  and no tools, unless the key is marked "Acts as me" (owner only, off by
  default).

What that means for PhoneBox: the status endpoint exists and is pollable,
but PhoneBox has no built-in widget that reads it, and its webhook widgets
are inbound — they display values pushed into PhoneBox, they do not poll an
outside API with a bearer key. Showing a SanRemes thread's status on the
PhoneBox panel would need something on the PC to push values into
PhoneBox's webhook endpoint. That push does not exist today. It is a
possible future step, not a feature, and it needs no new SanRemes endpoint:
the Bot API read above is already there.

## What it does not do

- It is not SanRemes. It does not replace the desktop app, the companion web
  app, or the Bot API.
- It does not talk to SanRemes bots. Its AI-session widgets watch Claude
  Code, Codex and OpenCode sessions on the computer, not SanRemes bots.
- It does not answer SanRemes approvals, and it does not list SanRemes bots
  or threads.
- It does not move SanRemes data anywhere. It has no cloud; the phone talks
  to the agent on the local machine over USB or the local network.

## Permission prompts

This is the one place PhoneBox answers something from the phone, and it only
covers the coding tools, not SanRemes.

Each agent is opt-in, in the PhoneBox settings under General:

- **Claude Code permission prompts**: turn it on and press Install hook.
  PhoneBox adds a `PermissionRequest` hook to `~/.claude/settings.json`
  (keeping a backup as `settings.json.phonebox.bak`). When Claude Code asks
  to run a command, edit a file or use a tool, the phone shows the project,
  tool and command or file, with Allow and Deny. If the phone is not
  connected or nobody answers in time, the hook returns no decision and
  Claude Code asks in the terminal as usual.
- **Codex permission prompts**: the same, with a hook added to
  `~/.codex/hooks.json`. A new Codex session needs to trust the hook once.
  Tested by PhoneBox with Codex 0.170.0.
- **OpenCode**: Allow, Deny and Always allow.

Answering in the coding tool's own window removes the card from the phone.
Remove the hook before deleting an account whose settings it was installed
into.

## Security notes

- Wi-Fi is off by default. Until it is turned on, the agent listens only on
  this computer (`127.0.0.1:8765`). With Wi-Fi on, the phone connects over
  HTTPS on port 8766 with a pinned certificate and a paired key.
- When Windows asks to let PhoneBox through the firewall, allow Private
  networks only.
- USB debugging should be authorized only on computers you trust.
- Windows release agents are still unsigned: SignPath Foundation has
  accepted PhoneBox and test signing works, but releases are signed once its
  release certificate is issued. SmartScreen or antivirus software may warn
  or block them; the installer notes this and the project's code signing
  policy is in its README.
- Read the install script before running it. PhoneBox's README links both
  scripts for exactly that reason.

## Setup guide: Windows laptop and Oppo K13 5G

Follow this in the morning, on the laptop, with the phone beside it. About
15 minutes if USB works first time; Wi-Fi pairing adds a few minutes.

### 1. Install the desktop agent on the laptop

1. Open a normal PowerShell window on the laptop.
2. Read the script first if you have not already:
   <https://raw.githubusercontent.com/ersinkoc/phonebox/main/setup.ps1>
3. Run it:

   ```powershell
   irm https://raw.githubusercontent.com/ersinkoc/phonebox/main/setup.ps1 | iex
   ```

   Setup downloads the latest release, checks its SHA-256 checksum, offers
   missing dependencies and start-at-login, and opens the settings at
   `http://127.0.0.1:8765`. Release agents include .NET, so no runtime
   install is needed.
4. If SmartScreen warns about an unsigned program, choose More info, then
   Run anyway. This is expected while releases are unsigned (see "Security
   notes" above).
5. Check the settings page opened in the browser. If it did not, open
   `http://127.0.0.1:8765` by hand, or double-click the PhoneBox tray icon.

### 2. Connect the phone over USB

1. On the Oppo K13 5G, open Settings, enable Developer options, then turn on
   **USB debugging**.
2. Connect the phone to the laptop with a data cable (a charge-only cable
   will not work).
3. Accept the authorization prompt on the phone ("Allow USB debugging" for
   this computer). Authorize only a computer you trust.
4. Let setup install the app, or use **Settings → General → Install the
   phone app** on the settings page.
5. The panel should wake and open on the phone when it connects. If it does
   not, open the PhoneBox app on the phone by hand.

### 3. Or pair over Wi-Fi instead (no cable, no developer options)

1. Install the APK on the phone from the latest PhoneBox release:
   <https://github.com/ersinkoc/phonebox/releases/latest>
2. On the settings page (`http://127.0.0.1:8765`), turn on **General →
   Wi-Fi & Tailscale → Let the phone connect without the USB cable**, click
   **Save**, then **Restart to apply** at the top.
3. When Windows asks, allow PhoneBox through the firewall for Private
   networks only.
4. Choose **Pair a phone over Wi-Fi**, scan the pairing QR code with the
   phone, and confirm the matching check code.
5. For automatic USB/Wi-Fi fallback, enable Wi-Fi and connect the phone over
   USB once.

### 4. Make it yours

1. On the settings page, under **Pages**, pick a template to start from:
   Home, System, AI quotas, Sessions, Music, Planner, Automation or a
   Control Deck template.
2. Drag and resize widgets, then **Save**. Use **Live preview** to see
   unsaved edits with live data.
3. On the phone, swipe, tap the page dots, or use the volume keys to move
   between pages.

### 5. Verify it is working

- The phone shows live PC numbers (CPU, RAM, network) that move when the
  laptop is busy.
- Unplug the USB cable: with Wi-Fi on, the panel stays connected; with
  Wi-Fi off, it drops, which is expected.
- Open a Claude Code session on the laptop and let it ask for a permission
  (only if the Claude Code prompt hook is turned on): the phone shows the
  request with Allow and Deny.
- Open the SanRemes companion in the phone's browser as before. PhoneBox
  does not change it, and SanRemes approvals still wait for the SanRemes
  app.

### 6. Optional: Claude Code prompts on the phone

1. In PhoneBox settings, **General → Claude Code permission prompts**,
   turn it on and press **Install hook**.
2. Start a new Claude Code session so the hook is live.
3. Leave the phone on the desk while coding: prompts arrive as cards with
   Allow and Deny. Anything unanswered falls back to the terminal prompt.

### If something goes wrong

- Panel does not appear on USB: check the cable carries data, USB
  debugging is on, and the phone's authorization prompt was accepted.
  Reconnecting the cable re-triggers it.
- Wi-Fi pairing fails: confirm the agent was restarted after turning Wi-Fi
  on (the line next to **Pair a phone over Wi-Fi** says "Listening on port
  8766" once it works), and that the firewall allowed Private networks.
- SmartScreen blocks the agent: More info, then Run anyway. The agent is
  unsigned until the project's release certificate is issued.
- Updates: run setup again; it updates or repairs the installation while
  keeping settings and pairings. The full troubleshooting guide is
  PhoneBox's [installation guide](https://github.com/ersinkoc/phonebox/blob/main/docs/SETUP.md).

## Sources

- PhoneBox README and installation guide, shallow clone of
  <https://github.com/ersinkoc/phonebox> (main, read 29 November 2026):
  what it shows, install steps, USB and Wi-Fi pairing, ports 8765/8766,
  permission-prompt hooks, security notes.
- SanRemes [Bot API](bot-api.md) and `server/bot-api-host.ts`: the
  `POST`/`GET /hooks/api/bots/<botId>/messages` endpoints, the
  `needs_approval` state, and the rule that nobody outside can give an
  approval.
- SanRemes `public/companion/app.js`: the companion polls thread state
  every 2 seconds and states that approvals cannot be given from outside.
