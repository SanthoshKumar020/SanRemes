# SanRemes use cases

What people actually use SanRemes for, grouped by who they are. Every use
case below is grounded in a shipped surface of the v1.5.0 release
(`origin/master`, commit `1bca3111`) — the README, the docs linked from
each entry, and the changelog. If a surface is not in the release, it is
not listed here as a use case.

## Status labels — read these first

| Label | Meaning |
|---|---|
| **Live** | In the current release as part of the stable core loop: install, start a company, approve the team and its tools, chat, approvals, Needs you, results. Still early and being hardened — see [known-limitations.md](known-limitations.md). |
| **Beta** | Shipped in the release and usable, but **not live-tested end to end against real accounts yet**. Expect rough edges. A dated live-test result is what removes this label, not a deploy. |
| **Template** | A starting point you add and configure. Nothing runs, and nothing touches your accounts, until you add it and grant it tools. The bot directory's **322 entries are templates, not 322 live bots** already working for you. |

Two honest limits apply to almost every use case below:

- **Connectors are per-tool, not "all apps connected".** Each connected
  app connects its own way — free official MCP servers / direct OAuth
  first, Composio with your own key as an optional extra, a self-hosted
  Connector Hub for advanced setups. Statuses in
  [connector-matrix.md](connector-matrix.md) (Working / Limited /
  Experimental / Broken) describe code paths, **not** a live-tested
  guarantee. Verify a connector with your own account before you rely
  on it.
- **The free local model is a tiny specialist.** SanRemes LLM v2
  (2.66M parameters, [sanremes-llm.md](sanremes-llm.md)) is the default
  when no provider is connected: no API key, no sign-in, nothing leaves
  the computer. It is **not a ChatGPT-level general model** — hard
  coding, long documents and computer control need a stronger provider
  (GitHub Copilot's free plan, a free Groq key, or your own
  Claude/Codex/Grok login).

And two things SanRemes is **not**: it is not AGI, and its
self-improvement is **bounded** — declarative proposals behind an eval
gate and human approval, with rollback. The app never rewrites its own
code and there is no true recursive self-improvement
([self-improvement.md](self-improvement.md)).

Platform note: Windows x64 has the only published installer, and it is
**unsigned** (SmartScreen: More info → Run anyway, only for the file
from the official GitHub release). macOS and Ubuntu run from source.

---

## Solo founder

### 1. Start a company from a goal, not a blank chat
- **What:** Describe the company in your own words, pick a starter pack
  (software, data, marketing, student, small business), and review a
  proposal — mission, team roles, tool checklist, first milestone —
  before anything starts. Nothing runs before you accept, and accepting
  connects no tool and shares no password.
- **How:** Home → Start a company → goal → pack → proposal → connect the
  required tools (skip the optional ones) → Company Overview → Meet the
  team → first milestone. Step by step:
  [company-first-run.md](company-first-run.md).
- **Status:** Live (the primary first-run path; setup is still being
  hardened, so expect rough edges).

### 2. Run a bot team that asks before it acts
- **What:** Each bot is a chat contact with its own personality, memory,
  model, computer and apps. Shell commands, file edits and questions
  surface as Allow / Deny / answer cards; a permission broker turns
  risky actions into decisions you make. Payment, OTP and password
  steps are always yours.
- **How:** Chat with a bot or a channel; approve or deny inline, or work
  the Needs you queue in Company Overview. Approval levels are per bot
  ([approval-levels.md](approval-levels.md)) — pick a stricter level
  than the default if you want every action carded.
- **Status:** Live.

### 3. Put recurring work on a schedule or a webhook
- **What:** "Every weekday at 9, summarise my inbox", monthly reports,
  check-backs ("chase the client Friday if they haven't replied"), and
  webhook triggers ("whenever our form calls, draft a reply").
  Schedules run once, on selected weekdays, or every 5–1,440 minutes.
- **How:** Tell a bot in ordinary language; it sets the trigger up and
  the chat shows a live card with Edit, Pause and Undo. Manage them
  under Triggers. Details: [routine-schedules.md](routine-schedules.md)
  and the Triggers section of the README. Webhooks use a local receiver,
  so SanRemes must be running to accept a delivery. App-event triggers
  ("whenever I get an email from Acme…") are a Composio-path feature,
  not part of the free MCP path.
- **Status:** Live for schedules, check-backs and local webhooks;
  Beta for app events (needs a configured managed connected-apps
  service; none is built in).

### 4. Draft marketing content you approve before anything posts
- **What:** A separate cron-driven growth service drafts a daily
  reel/content post, claim-checks it, and queues it in Company
  Overview → Growth. Approved drafts export ready for Buffer. It never
  posts, sends or pays by itself.
- **How:** Deploy `growth-service/` on Vercel yourself, then approve or
  reject drafts in the Growth panel
  ([growth-engine.md](growth-engine.md), [OPERATOR.md](OPERATOR.md)).
  Normal users never deploy anything — this one is operator-run.
- **Status:** Beta (experimental; not deployed by default, not
  live-tested end to end).

### 5. Let the app propose small improvements to itself — bounded
- **What:** Local outcome/friction events become proposals: playbook
  lessons for bots, prompt tweaks, UI ordering/copy, feature flags.
  Every proposal passes validation and an eval gate, needs your
  approval, and can be rolled back to the last known good bundle.
- **How:** Review proposals in Settings → Features; sharing is off by
  default (tier 0, local only). The optional hosted `rsi-service/` is
  operator-deployed ([self-improvement.md](self-improvement.md)).
- **Status:** Beta. Bounded by design: not AGI, not true RSI, no
  self-rewriting code.

### 6. Check in from your phone: Telegram bridge and mobile remote
- **What:** Link Telegram by scanning one QR code — no bot to create, no
  token to paste — then use `/status`, `/companies`, `/needs`, `/ask`,
  `/pause`, `/resume`, `/unlink`, with pings when SanRemes needs you.
  Separately, the browser UI installs as a phone web app (PWA) over an
  HTTPS link, Tailscale, or your own proxy; a plain LAN link works only
  on the same Wi-Fi.
- **How:** Settings → Connected apps → Telegram → Enable → scan → tap
  Start ([telegram-bridge.md](telegram-bridge.md)). Phone web app:
  [phone-web-app.md](phone-web-app.md).
- **Status:** Beta. The Telegram bridge is experimental and **not
  live-tested** against a real account and deployed relay yet; hosted
  and mobile connectivity is still being built.

### 7. Freefall: a voice-and-screen agent on your own computer
- **What:** An in-app Freefall mode that stays active until you stop it,
  with overlay, hotkey and screen capture, browser control through the
  system Chrome/Edge, and a local desktop executor on Windows — acting
  in front of you, with payment/OTP/password steps human-only.
- **How:** Use the Freefall button in the desktop app; choose "This
  computer" for local control where the platform boundary is certified
  ([computer-use-integration.md](computer-use-integration.md)). Ubuntu
  Wayland host control stays disabled while its safety gate is
  unresolved; Xorg needs explicit opt-in.
- **Status:** Beta (shipped since the 1.1.0 line; platform capability
  varies — see the Desktop capability status table in the README).

---

## Small business (SMB)

### 8. A small-business team from the starter pack
- **What:** Invoicing, Social Media, Bookkeeping Assistant and Customer
  Support Writer roles that draft and queue work — invoices, replies,
  posts — while you approve anything external or financial.
- **How:** Start a company → Small business pack → review the proposal →
  connect the required tool (Stripe) or skip it and work draft-only
  ([company-first-run.md](company-first-run.md)). Check each tool's real
  state in [connector-matrix.md](connector-matrix.md) first.
- **Status:** Template (the pack is a starting team you configure; its
  connectors are per-tool and not live-tested).

### 9. Customer-reply drafting with a human send button
- **What:** Bots draft support and sales replies from your instructions;
  nothing sends until you approve the card. Connected apps (free MCP /
  direct OAuth first, e.g. Google Workspace, Notion, GitHub where the
  provider offers a server) let bots read context you grant, per bot.
- **How:** Connect the app, grant it to the specific bot, and keep the
  bot on an approval level that cards sends. Free servers and their
  limits: [free-mcp-servers.md](free-mcp-servers.md); optional Composio
  path with your own key: [composio.md](composio.md).
- **Status:** Live for drafting and approvals; Beta per connector
  (verify with your own account — "Working" in the matrix is a code
  path, not a live test).

### 10. Bookkeeping and invoice preparation
- **What:** A bookkeeping/invoicing bot prepares the paperwork —
  summaries, draft invoices, follow-up reminders on a schedule — and
  queues it for your approval instead of moving money itself.
- **How:** Small business pack (use case 8) plus a scheduled routine
  (use case 3). Any payment step stays yours.
- **Status:** Template (roles and routines you configure; payment
  connectors are per-tool Beta at best).

### 11. A data team that turns raw files into answers
- **What:** Coordinator, Data Engineer, Analyst and QA roles working in
  a folder you choose, with Google Sheets as the pack's required tool.
- **How:** Start a company → Data company pack → choose the working
  folder → first milestone ([company-first-run.md](company-first-run.md)).
- **Status:** Template (pack) on the Live company loop; connector state
  per the matrix.

### 12. Share a working department with another SanRemes user
- **What:** Export a bot or a whole department as a template folder —
  bots, instructions, skills, group chats, routines (paused), apps by
  name — and publish it to the community repository or save it locally.
  Chats, memory, keys and connection addresses never go in.
- **How:** Department … menu → Share, or ask a bot to publish itself;
  the other side adds it with + → Import
  ([team-sharing.md](team-sharing.md)).
- **Status:** Live.

---

## Freelancer

### 13. One channel per client, without cloning your bots
- **What:** Work, Personal and each client project in separate channels,
  each with its own transcript, shared instructions, working folder,
  responder rules and bot roster.
- **How:** Create a channel per client and file it under a named
  context; rename it or change members as the engagement changes
  (Channels section of the README).
- **Status:** Live.

### 14. A marketing/content team for client delivery
- **What:** Coordinator, Strategist, Copywriter, Designer and Analyst
  roles (Notion is the pack's required tool) to draft campaigns and
  content you review before delivery.
- **How:** Start a company → Marketing company pack
  ([company-first-run.md](company-first-run.md)); or install a complete
  team from one Markdown file from the
  [sanremes-teams](https://github.com/SanthoshKumar020/sanremes-teams)
  repository via Teams → Import — connections stay off until you
  approve them and routines arrive paused.
- **Status:** Template (pack/team file) on the Live company loop.

### 15. Start free and offline with the built-in local model
- **What:** With no provider connected, SanRemes LLM v2 is the default:
  no API key, no sign-in, nothing leaves the computer — good for
  SanRemes help and light company tasks. On Windows x64 with no usable
  Python, first use downloads a pinned, hash-verified Python+numpy
  runtime (~24 MB) once, then runs fully offline.
- **How:** Install and open the app; connect Copilot (free), Groq
  (free key) or your own provider later for heavy work — a connected
  provider keeps priority and nothing falls back to a paid provider
  silently ([sanremes-llm.md](sanremes-llm.md)).
- **Status:** Live, with the honest limit stated up top: a tiny
  specialist, not a ChatGPT replacement. Windows real-PC first run is
  still to be live-verified.

### 16. Listen to overnight work, or talk to a bot
- **What:** Press the speaker on any reply, have a bot read answers as
  they land, or hit call for a take-turns conversation that asks for
  approvals out loud. Built-in system voices are free and need no key;
  Fish Audio, Grok (xAI) or a local Chatterbox server are options.
- **How:** Pick a voice in the agent profile; paste a cloud key once if
  you choose a hosted voice ([voice-mode.md](voice-mode.md)).
  Dictation is on-device on macOS and via Fish Audio speech-to-text on
  Windows/Linux.
- **Status:** Live for built-in voices; Beta where a hosted key or
  platform gap applies (see known limitations).

---

## Developer

### 17. A software company pack that ships an app
- **What:** Coordinator, Developer, QA, DevOps and Designer roles
  working in your folder, GitHub as the required tool, first milestone
  like "first working version in the room, reviewed by QA".
- **How:** Start a company → Software company pack → choose the working
  folder ([company-first-run.md](company-first-run.md)). Bots run on
  the agent CLIs already on your machine (`claude`, `codex`, `grok`) or
  free Copilot/Groq — your logins, no proxy in the middle.
- **Status:** Template (pack) on the Live company loop; GitHub connector
  state per the matrix.

### 18. Chat with your bots from inside VS Code
- **What:** The VS Code extension talks to your running SanRemes over
  the local Bot API, or chats directly with Groq, Gemini, OpenAI,
  Claude, DeepSeek, Grok, Mistral or Copilot from an API key with no
  desktop app at all (Direct mode): file context, Chat / Plan / Build
  modes, diffs, checkpoints, terminal commands, permission modes.
- **How:** Install the `.vsix` via Extensions → Install from VSIX (no
  marketplace listing), then pick Bot API or Direct mode
  ([vscode-extension/README.md](../vscode-extension/README.md)).
- **Status:** Beta (VSIX install, not on the marketplace; Direct mode
  needs your own provider key except Copilot).

### 19. Orchestrate SanRemes from another MCP client
- **What:** A local stdio MCP server lets Claude Desktop, Cursor or
  another MCP client inspect bots and channels, read/search compact
  transcript pages, create and configure bots/channels/tasks, send
  work, wait for completion, switch models and interrupt turns. It
  deliberately cannot approve requests, delete data, change credentials
  or control computer lifecycle — those stay in the human-facing app.
- **How:** Configure the client to run `sanremes mcp` (or `pnpm mcp`
  from a checkout) while the desktop app runs
  ([mcp-server.md](mcp-server.md)).
- **Status:** Live (bounded by design; write tools need a paired
  session in packaged builds).

### 20. Drive a workspace from scripts and CI
- **What:** The `sanremes` command sets a team up from a file, gives a
  bot one job, waits until it and every teammate it asked are done, and
  exports what they made — one JSON document with `--json`, exit codes
  a script can branch on.
- **How:** `sanremes team apply team.yaml`, then
  `sanremes run "Room Lead" "…" --export ./out`
  ([headless-cli.md](headless-cli.md)). This fork is not published to
  npm yet, so run it from a checkout (`pnpm sanremes`).
- **Status:** Beta (shipped CLI; run-from-checkout, sign-in and pairing
  rules apply).

### 21. Bring your own tools and engines, zero code
- **What:** Add your own MCP tool servers, point any engine at a custom
  CLI binary or an OpenAI/Anthropic-compatible endpoint (OpenRouter,
  Fireworks, DeepSeek, Cline…), and choose per bot which connections it
  may use.
- **How:** [custom-mcp-servers.md](custom-mcp-servers.md),
  [custom-engines.md](custom-engines.md), Settings → Engines. Keys are
  stored locally and write-only in the UI.
- **Status:** Live (your servers/endpoints, your limits; free MCP
  servers carry no app-event triggers).

### 22. Give a bot a computer: cloud, local VM, or this machine
- **What:** Each bot can use a cloud Linux desktop (Boat, paid after
  trial), an isolated Local VM, or — where the platform safety boundary
  is certified — your own computer, with a live screen preview and
  "Open desktop" takeover. The embedded browser is driven inside the
  chat, so you watch the bot browse.
- **How:** Open the Computer panel and pick the target
  ([computer-use-integration.md](computer-use-integration.md)). Host
  control: macOS and Windows supported, Ubuntu Xorg beta with opt-in,
  Wayland disabled.
- **Status:** Beta (platform-dependent; cloud computers can incur
  third-party charges).

### 23. Self-host on a VPS or an always-on machine
- **What:** Run the harness on your own server and pair the desktop app
  and phone to it, instead of keeping a laptop awake for routines and
  webhooks.
- **How:** `pnpm sanremes serve` with one way in — `--public-url` behind
  your own proxy, `--domain`, `--tailscale`, `--lan`, or `--tunnel`
  ([self-hosting.md](self-hosting.md), [deploy-vps.md](deploy-vps.md)).
- **Status:** Beta (hosted/mobile connectivity still being built;
  remote access is opt-in and pairing-gated).

---

## Student

### 24. A student team for study and applications
- **What:** Resume Reviewer, Study Planner, Research Assistant and
  Application Writer roles; Google Docs is the pack's required tool.
  The goal is in your words — "get the study done and the application
  sent".
- **How:** Start a company → Student pack → review the proposal → first
  milestone ([company-first-run.md](company-first-run.md)).
- **Status:** Template (pack) on the Live company loop; connector state
  per the matrix.

### 25. Study routines and check-backs that keep you honest
- **What:** Scheduled study sessions, a weekly review summary, and
  check-backs ("check whether I finished the problem set at 8 pm")
  that wake the same bot in the same conversation.
- **How:** Ask in ordinary language (use case 3). Routines run while
  SanRemes is running; a check-back that came due while the computer
  slept runs once, late, and says so
  ([routine-schedules.md](routine-schedules.md)).
- **Status:** Live.

### 26. Start with no card and no subscription
- **What:** Three free ways in: the built-in local SanRemes LLM (no key,
  offline after first setup), GitHub Copilot's free plan (sign in with
  GitHub in the app, no card), or a free Groq API key. Free tiers have
  the provider's own limits; when one runs out, bots pause until it
  resets or you switch model.
- **How:** Quick start in the README; model limits in
  [sanremes-llm.md](sanremes-llm.md) and
  [known-limitations.md](known-limitations.md).
- **Status:** Live (with the tiny-model and free-tier limits stated).

### 27. Pick a ready-made bot from the directory
- **What:** Browse 322 bot role templates, add one, configure it, grant
  it only the tools it needs. A template is a starting point — it does
  nothing until you add it.
- **How:** Open the bot directory in the app, add a template, set its
  model and approval level, connect tools per bot. Share your own back
  with use case 12.
- **Status:** Template.

---

## What is not a use case (yet)

- **Autonomous posting/sending/paying.** Growth drafts, replies and
  invoices queue for human approval. Nothing external, financial or
  irreversible happens without you.
- **A ChatGPT replacement in the box.** The local model is a tiny
  specialist; general intelligence comes from a provider you connect.
- **AGI or true recursive self-improvement.** Bounded proposals, eval
  gate, human approval, rollback — that is the whole loop.
- **322 live employees.** 322 templates. You hire by adding one.
- **Every app, connected and verified.** Per-tool connector states,
  several limited/experimental/broken, none live-tested until a dated
  pass exists in [p0-live-test.md](p0-live-test.md) or
  [connector-live-test.md](connector-live-test.md).
- **A signed, store-listed install everywhere.** Windows installer is
  unsigned; macOS/Ubuntu run from source; the VS Code extension is a
  VSIX, not a marketplace listing.

Found a use case that works for you and is not listed? It belongs here
only once the surface ships in a release — open a PR against this file
with the doc that proves it.
