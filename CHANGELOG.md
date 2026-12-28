# Changelog

All notable changes to SanRemes are recorded here. Versions follow the desktop app's
`package.json` version and its GitHub releases. Entries are summaries of what shipped in each
version, written from the commit history — not a promise that every feature works on every
platform; see [docs/known-limitations.md](docs/known-limitations.md) for current limits.

## 1.8.0 — 2026-12-28

AgentOS systems in Hermes Studio: WhatsApp voice setup plan (QR pairing,
opt-in check, test-call script, human handoff), six-role agent-company
builder from one prompt, sales pipeline (scoring, day 3/7/14 follow-ups,
suppression, approval queue), sales-repo integration registry with a
licence/security evaluation gate, film shot-pack templates on the
storyboard, OS views logic (crew deck, handoff map, bottleneck, draft-deck
swipe + undo, inbox priority, task score), AI views logic (provenance
source cards, search branches, memory clusters, watchlist, broadcast gate,
mission control), one dashboard over all agents with never-cut-off model
fallback routing, and a permission-first voice-assistant state machine
with morning brief. Plus comment-keyword lead magnets and a carousel
builder. Honest limit: plans, gates and demo data only — no live WhatsApp
sender/caller, no mic capture, nothing auto-sends, posts or pays; every
external step waits for founder approval. See docs/agentos-systems.md.

## 1.7.0 — 2026-12-28

Hermes Studio in the primary rail: agent office floor (desks, approval
desk, lounge, blocked corner), 6-shot storyboard with identity/location
lock pasted verbatim into every shot prompt, render blocked until all
6 shots are approved, and approval-gated 3D/Blender provider hooks
(free/local first; paid video APIs optional, your key + approval).
Storyboard approvals persist across restarts (validated local storage,
resettable). Honest limit: no live render executor yet — studio plans
and gates renders, it does not render video itself.

## 1.6.0 — 2026-12-27

Accounts and country pricing: optional Supabase sign-in (email/Google),
14-day Pro trial, and a pricing screen that shows prices in your country's
currency — India ₹399/mo (₹2,999/yr, Founder Lifetime ₹4,999), UK £19/mo
(£149/yr), Europe €19/mo (€149/yr), rest of world $19/mo ($149/yr) — with
a manual country selector. Paid checkout is not open yet; no one is
charged. The free local app and SanRemes LLM (Free, Local) work without an
account exactly as before. Also: 27 documented use cases.

## 1.5.0 — 2026-12-27

SanRemes LLM (Free, Local) is the default model when no provider is
connected: the app's own tiny specialist (2.66M parameters, trained from
scratch for SanRemes help and company tasks), no API key or sign-in. A
provider already connected keeps priority; nothing falls back to a paid
provider silently. On Windows x64 the app downloads a pinned, hash-verified
Python+numpy runtime (~24 MB, python.org + PyPI) automatically on first use
when no system Python is present, then runs fully offline. Honest limits:
small specialist, not ChatGPT-level; hard work is better on Copilot (free)
or Groq. Approvals and payment/OTP rules unchanged. Windows real-PC
first-run still to be live-verified.

## 1.4.1 — 2026-12-23

Fix-all-issues polish: honest connector state, less experimental noise,
first-run hardening, operator/P0 docs. No new feature layer.

### Fixed
- Free-MCP connections now reflect Connected on company wizard/Overview rows
  (merged inventory); wizard primary Connect is the free route where one
  exists, Composio/Apps is the advanced secondary; Limited tools labelled
  safe-to-skip consistently.
- Growth/self-improvement/Telegram experimental panels hidden until
  configured (single setup card, Power disclosure), stable/experimental tags.
- Company first-run empty/error states each have one clear CTA, including
  resuming a draft company setup instead of dead disabled actions.

### Added
- docs/OPERATOR.md consolidated deploy + secret-handling checklist for the
  Telegram relay, RSI service and growth service.
- docs/p0-live-test.md live-test script + failure-log template.
- Stable vs experimental labeling and version guidance in README/docs;
  322 bot templates wording; server/index.ts split plan.

Still not live-tested with external users, real connector accounts or a
deployed relay; installer unsigned. See known limitations.

## 1.4.0 — 2026-12-23

Growth engine (experimental): a separate cron-driven Vercel service that drafts
marketing content and queues it for human approval. Bounded autonomy — it never
posts, sends or pays by itself.

### Added

- **Growth service** (`growth-service/`): deployable Vercel service woken by
  Vercel Cron (daily reel/content draft, weekly experiment proposal), with
  deterministic claim-checking, an approval queue + admin page, Buffer-ready
  export of approved drafts, metrics ingest, and a fundraising lead CRM
  (research/score/draft only). State in Upstash Redis; free LLM keys
  (OpenRouter/Groq/Gemini) via env, template drafts when no key is set.
  Serverless is not always-on — cron + idempotent jobs + external state is
  the honest equivalent for a daily loop. Not deployed by default; see
  `growth-service/README.md` and [docs/growth-engine.md](docs/growth-engine.md).
- **Company Growth panel:** Company Overview shows drafts awaiting approval,
  metrics and leads from your deployed growth service; approve/reject there.
  Approval only marks a draft export-ready — nothing is posted or sent.
- **Reel pipeline** (`growth-service/reel/`): programmatic 9:16 reel script
  (Kokoro TTS + FFmpeg captions, product-capture placeholder, AI-disclosure
  metadata, `--dry-run` plan). Rendering stays local.
## 1.3.0 — 2026-12-23

Bounded self-improvement MVP (experimental): SanRemes can learn from local
outcomes and friction, with human approval — not autonomous self-modification.

### Added

- **Local improvement log + telemetry tiers:** task/connector/UI-friction
  events stored locally; sharing is off by default (tier 0), metrics-only at
  tier 1 (no content), redacted traces at tier 2. See
  `docs/self-improvement.md`.
- **Playbook learning:** a reflector turns repeated failures/corrections into
  proposed playbook bullets with helpful/harmful counters; nothing applies
  without approval in Settings → Features. Approved bullets are injected into
  bot prompts. Playbook entries can be viewed, edited and deleted.
- **Eval gate + rollback:** proposals and config bundles must pass a golden
  test set; config bundles are schema-validated (no arbitrary JS/CSS/HTML),
  canary-gated, signature-verified when a public key is pinned, and roll back
  to the last known good bundle.
- **UI config loop:** Home order/visibility/density/copy can be adjusted by
  approved config proposals generated from local friction metrics.
- **RSI service** (`rsi-service/`): deployable Vercel service for opt-in
  metrics ingest, versioned config bundles (ETag polling) and an
  admin-token-protected proposal review page. Not deployed by default; see
  `rsi-service/README.md` for deploy steps.

Not live-tested with real users or a deployed service yet; improvement
proposals are rule-based in this release (LLM reflector is an interface).

## 1.2.0 — 2026-12-23

Telegram bridge (experimental): control SanRemes from Telegram by scanning a QR.

### Added

- **Scan-only Telegram linking:** Settings → Connected apps → Telegram → Enable
  shows a QR; scan it, tap Start in the bot, and the chat is linked. No bot
  token in the app — a hosted relay holds the bot (see
  `relay/telegram-relay/` and `docs/telegram-bridge.md`). Commands:
  help, status, companies, needs, ask, pause, resume, unlink. Needs-you and
  milestone notifications can be toggled.
- **Advanced own-bot mode:** paste your own BotFather token instead; it is
  sealed in the Vault, write-only, and never returned by any API.
- **Relay service** (`relay/telegram-relay/`): deployable Node service, token
  from server environment only, hashed device secrets and pair codes,
  3-minute one-time pairing, allowlist forwarding, rate limits.

Not live-tested against a real bot/relay yet; the relay must be deployed and
its URL configured before scan-only linking works end to end.

## 1.1.4 — 2026-12-23

Still-needs-attention round: feedback path and soft-launch readiness.

### Added

- **First-run feedback for everyone:** Settings → About → Help now shows
  "Send feedback" to all users (not only Power mode), opening the new
  GitHub first-run feedback issue template.
- **Soft-launch checklist** (`docs/soft-launch-checklist.md`): recruiting
  5–10 first-run testers, honest outreach templates, a 20-minute test
  script, logging and success criteria, and code-signing options.
- **Connector live-test procedure** (`docs/connector-live-test.md`):
  per-tool pass/fail steps to promote matrix statuses from code-path
  ratings to live-verified; no connector is claimed live-tested yet.
- **Issue templates** for first-run feedback and connector bugs.

## 1.1.3 — 2026-12-23

Residual polish round: honest required tools, Overview as daily home, empty states.

### Changed

- **No Experimental/Broken tool is required at first run:** BigQuery and Google Analytics
  demoted to optional (Google Sheets / Notion are the required tools); Figma (Broken) removed
  from the Software pack. Experimental tools are labelled "may not connect yet, safe to skip"
  in the wizard and Overview, including in older saved proposals.
- **Multi-tool connect race fixed:** connecting several tools in one session no longer loses
  flips, double-announces, or lets a stale inventory read un-connect a row; the
  "connected just now" message names every tool that flipped.
- **Overview is the daily home:** closing the wizard after creation lands on the expanded
  Overview; Meet / Assign / Activity / Workspace are large primary actions; Needs-you
  blocked-bot items have one-click Connect / another way / Skip in place.
- **Team Meeting grid leads:** grant banner demoted below the bot tiles and hidden when
  nothing is left to grant; ask-the-team is a prominent panel.
- **Workspace:** Open in Cursor alongside folder/VS Code (desktop only); pending safe-apply
  proposals sort first, auto-open with diff and full-size Approve/Reject.
- **Empty states:** no-connections card with one Connect action; empty team/folder states
  each carry one clear action.

### Documented

- Docs and website aligned with the connector matrix: no marketplace/hundreds-of-apps
  claims, Windows-only unsigned installer with SmartScreen steps, macOS/Linux run from
  source, 322 bots stated as templates. Connector ratings remain from code paths,
  not live-tested.

## 1.1.2 — 2026-12-23

Fix round: first-run reliability, connector honesty, progressive disclosure.

### Changed

- **Missing required tools strip** on Company Overview after a limited start, with one-click
  reconnect/grant and Skip for now; late grants after activation are now possible.
- **No silent connect hangs:** wizard, overview, Apps panel and connector cards time out into
  a recoverable Needs attention state with Retry/Skip on OAuth cancel or network drop.
- **"Connected just now" toast** when a tool flips to Connected; own-Composio-key setup buried
  behind an Advanced toggle, default UI is free/direct paths.
- **Progressive disclosure:** first-run Home shows Company + New chat, the rest behind More;
  Freefall entry appears with Power mode; Settings grouped Basics / Company / Advanced.
- **Team Meeting polish:** current task on role tiles, voice on/off for read-aloud; pending
  workspace changes card on Overview linking to safe-apply diff review; live role presence in
  the team folder section.

### Documented

- **Connector status matrix** ([docs/connector-matrix.md](docs/connector-matrix.md)):
  Working / Limited / Experimental / Broken per company-pack tool from actual code paths,
  explicitly not live-tested. Figma is Broken, several required tools are Experimental or
  key-gated — the matrix says which.
- SmartScreen "More info → Run anyway" guide for the unsigned Windows build; macOS/Linux
  honestly run-from-source, no published installers claimed.

Not live-verified on a clean machine yet; external first-run testing is still owed.

## 1.1.1 — 2026-12-23

Fix round: company primary path, connector states, docs honesty. Also merges the local master
line (review fixes, student + small-business company packs, Tamil core UI, results library,
health check, installer fixes) into the 1.1.0 Freefall line so version and code agree.

### Changed

- **Company Overview is now the landing surface** after starting a company: goal, first
  milestone, team status, Needs you blockers, connections, team folder (Open folder / Open in
  VS Code), Meet the team, Assign work to the Coordinator, and activity in one place. Companies
  sit directly under the Home "Start a company" flagship instead of at the bottom of Home.
- **Wizard required-tools flow:** proposal and connect steps show required tools first, optional
  tools collapsed under "connect later"; step indicator; honest continue label ("Start the
  team" vs "Continue with limited tools"); done step lands on the overview.
- **Connector states:** every app tile and wizard tool row shows Ready / Connecting… /
  Connected / Needs attention (with the exact reason) / Unavailable — Coming soon. Per-tool
  Skip for now and Connect another way in the wizard; role grants ("Used by Developer, QA…")
  on each tool row; connections auto-refresh after browser sign-in instead of needing
  "Check again".

### Documented

- **Company primary path.** The first-run path — Home → Start a company → goal → pack → proposal →
  connect the required tools (skip the optional ones) → company overview → Meet the team → first
  milestone — is now documented step by step in
  [docs/company-first-run.md](docs/company-first-run.md), including failure recovery: skipping a
  tool, cancelling an OAuth sign-in, and unblocking a bot from Needs you.
- **Connector states, honestly.** [docs/known-limitations.md](docs/known-limitations.md) now lists
  how connected apps actually stand: free MCP servers and direct OAuth first where a provider
  offers them, Composio optional with your own project key, the self-hosted Connector Hub as an
  advanced option, and the tools that are limited, gated or need extra setup.
- **Docs claims cleanup.** Removed the inflated Composio app-count claims from the README and
  aligned every connector description with the real path above. Added a
  one-sentence positioning line, a Known limitations section (including that the 322 directory
  bots are templates, not live bots), and corrected the Windows download link to the current
  1.1.0 release. Aligned the introduction of [docs/composio.md](docs/composio.md) with the same
  wording.

## 1.1.0 — 2026-12-20

The Freefall line: an in-app voice-and-screen agent that can act on the computer in front of you,
released as a Windows installer. This entry summarises the 1.0.6–1.1.0 commits that led to it.

### Added

- **Freefall out of the box (1.1.0).** Browser control through playwright-core driving the system
  Chrome/Edge, plus a local PowerShell desktop executor on Windows — no separate pairing step.
  Speech errors surface in the UI instead of failing silently, and retry spam was removed.
- **Freefall in the app (1.0.9).** A Freefall button and voice mode that stays active until you
  stop it, with an overlay, hotkey and screen capture, a model planner, and a mobile remote PWA
  on the same Wi-Fi.
- **Freefall and Jarvis pages (1.0.8).** Served at `/freefall/` and `/jarvis/` instead of falling
  through to the single-page app.
- **Freefall executor wired (1.0.7).** Browser DOM control plus Windows UI Automation as composite
  "hands", behind the mode and safety gate. Payment, OTP and password steps stay human-only.
- **Page actions and workflow blocks (1.0.6).** Original implementations of AI page
  act/extract/validate/prompt, a selector-first hook with AI fallback, workflow blocks, form
  filling, download handling and livestream status.
- **Freefall-style voice and screen modes** in the next-agent core, alongside the executor work
  above.

### Notes

- 1.1.0 is the current published Windows release. macOS and Ubuntu still run from source; see
  [docs/known-limitations.md](docs/known-limitations.md).
- Earlier development (the 0.1.x line, the company/team features, connected apps, and the
  next-agent core) predates this changelog and is recorded in the git history.
