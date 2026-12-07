# Hermes Team Mode — 266 plugins → SanRemes native map

- **Source:** https://agentos.guide/free/hermes-team-mode-free-plugins/ (AI Profit Boardroom catalog; read in full, 1,776 lines, 2026-12-03). Raw HTML also fetched and parsed to verify counts: 267 `hermes plugins install …` occurrences = 266 plugin entries + 1 setup-example line (`hermes plugins install <name>` in "Set it up").
- **Date:** 2026-12-03
- **Base commit:** `80b6bab1` (merge review-2026-11-30-fixes: repo review fixes + all 10 feature ideas), worktree `~/workspace/sanremes-hermes-map`, branch `hermes-map-build`
- **gstack-pack HEAD:** `5da98201` (3 commits: `63d568eb` office-hours / plan-review / ship-review skills with second-model reviewer + evidence-carrying verification reports; `5908b2e4` destructive-command guard extensions — 5 new safety-floor rules — + lean skill loading, core-set mechanism, wiring NOT applied; `5da98201` measured evals + delete-what-loses rule), worktree `~/workspace/sanremes-gstack-pack`
- **Method:** every plugin read from the catalog (name + one-line description + "needs an account" flag); every adapt candidate's linked GitHub repo license-checked via the GitHub API (or the repo page where the catalog links off-GitHub). MIT / Apache-2.0 = reimplement as original SanRemes code — NEVER copy Hermes/plugin code, patterns only, original wording. GPL / AGPL / proprietary / no-license-found = skip. Paid-account-only = skip unless the user already has that account (he does not, except GitHub, Google Calendar, Spotify, Telegram — and even then, only adapt if the SanRemes connector already exists).
- **Dedup (a) — the 10 features merged at 80b6bab1:** (1) setup health check + doctor checks — `src/components/SetupHealthCheck.tsx`; (2) repeat-weekly — `src/lib/repeat-weekly.ts`; (3) change-bot re-runs the ask on switch — merge `615c5652`, `src/components/AutoPickNote.tsx`; (4) Tamil core UI keys — `src/locales/ta.json`; (5) CSV before/after diff — `src/lib/csv-diff.ts`, `src/components/CsvBeforeAfterView.tsx`; (6) templates clipboard share, NO publish-to-gallery — `src/components/ChatMoreMenu.tsx` (`shareAsTemplate` + `exportSavedTemplate`); (7) results library via `GET /api/results/library`, capped at 200 — `server/routes/results.ts` (`LIBRARY_LIMIT = 200`); (8) free-tier one-click Copilot Free switch — `src/lib/copilot-free.ts`; (9) student + small-business Company job packs, NO Coordinator role — `src/lib/company.ts` (`COMPANY_PACKS`: `student`, `small-business`); (10) Linux installers verified, macOS config only — `scripts/cua-linux-release.mjs`, `scripts/linux-after-install.test.mjs`, `scripts/mac-thin.mjs`. Anything these cover is already-have.
- **Dedup (b) — gstack pack:** `skills/office-hours`, `skills/plan-review`, `skills/ship-review` (second-model reviewer + verification reports), 5 new safety-floor rules (`server/safety-floor.ts`), lean skill loading (`server/skill-lean-load.ts`, wiring NOT applied), measured evals + delete-what-loses rule (`docs/gstack-pack-delete-what-loses.md`). Anything it covers is already-have, not adapt.
- **Dedup (c) — CORRECTION, governance reality (verified in repo):** there is NO "Rakazo always-ask floor" — zero hits for `rakazo` in `server/`, `src/`, `skills/`, `docs/`. The real governance is Layer C (`server/governance/`: `classify.ts`, `engine.ts`) + `server/safety-floor.ts` + `isAlwaysAskTool` for credential tools (`server/governance/classify.ts:48`). Verified real gaps: (1) the floor is inert on Windows by design (`server/safety-floor-gate.ts:2,30–38` — "always false on Windows"); (2) computer-use `run_command` is not checked by the floor — zero `safety` references in `server/computer-use/*.ts`; it is gated only by a separate unrestricted terminal grant (`server/drivers/agents-catalog.ts:164`); (3) an `ask` verdict falls through to execution in `server/drivers/agents-call.ts` — only `deny` is handled, with the comment "An ask defers to the Layer A card path; this process has no card channel"; (4) MCP tools fall into class `other` via the `mcp__` prefix rule (`server/governance/classify.ts:137`), but there is no per-server MCP governance (no per-server allow-list / scoping in Layer C). Governance plugins below are judged against THAT reality: a plugin fills a real gap only if it touches one of (1)–(4) or adds a genuinely missing mode (read-only mode, trust tiers, checkpoints, receipts); a plugin that merely restates Layer C / the floor / approval cards is already-have.
- **"OmniRoute" note:** no file literally named OmniRoute exists at base; the free-model chain is `server/drivers/openrouter-free.ts` (`FREE_MODEL_PREFERENCE`, `:free` models) + `server/drivers/circuit-breaker.ts`. Fusion / Vibe Relay / Calling Mom are judged against those two files.
- **Polytropos router note:** the v0.1.39 Polytropos router does not exist yet at base (zero hits for `polytropos` in `server/`, `src/`, `skills/`, `docs/`). `decider` is mapped as the router's System-1 core to build, not as a duplicate.
- **Department counts:** every department count below matches the catalog header exactly — no discrepancies to explain.

## Counts

| Department | Already-have | Adapt-as-native | Skip | Total |
|---|---|---|---|---|
| 🤝 Delegate | 9 | 9 | 11 | 29 |
| 🧩 Sub-agents | 5 | 7 | 11 | 23 |
| 📋 Task boards | 26 | 18 | 88 | 132 |
| 🐝 Swarms | 1 | 3 | 12 | 16 |
| 🎛️ Orchestrate | 2 | 2 | 5 | 9 |
| ✅ Review | 7 | 5 | 7 | 19 |
| 💬 Team chat | 5 | 5 | 13 | 23 |
| ⚙️ Workers | 3 | 3 | 9 | 15 |
| **Total** | **58** | **52** | **156** | **266** |

Buckets: **HAVE** = already-have · **ADAPT** = adapt-as-native (license stated) · **SKIP** = skip-with-reason.

## 🤝 Delegate (29)

| Plugin | Bucket | Reason |
|---|---|---|
| Agent Builder | HAVE | `skills/team-builder` + `skills/skill-creator` cover building specialist bots by interview. |
| Hermes Handoff | HAVE | Versioned thread summaries (v0.1.36) carry context across sessions. |
| Hermes Teammates | HAVE | Named specialist bots in the Company workspace (`src/components/company/CompanyWorkspaceView.tsx`). |
| Waypoint | ADAPT | License MIT (`mochiNJ/hermes-waypoint`). Native form: server module + status-bar widget — who waits on what, with reminders. |
| WhatsApp Team Inbox | SKIP | Needs an account (TimelinesAI); user has none. |
| arena-skill | SKIP | Repo `J182Razor/hermes-arena-skill` exists but has NO license file → no-license-found, skip per rule. Race value covered by the Joust adapt. |
| decider | ADAPT | License MIT (`greqone/hermes-decider`). Native form: server module — System-1 auto-router for delegation; the Polytropos router does not exist yet at base, so this is the router core, not a duplicate. |
| Delegation Gate | ADAPT | License MIT (`kenpritchard/hermes-delegation-gate`). Native form: server module — ask a person before `delegate_task` spawns subagents; a human gate on delegation. |
| External Agents for Hermes | SKIP | Routes delegation to an external AGY runtime; SanRemes has its own agents bridge + fail-closed governance. |
| External Agents: AGY companion | SKIP | Needs an account (paired AGY backend). |
| Flota | SKIP | Needs an account; SSH delegation to own machines. |
| Handsoff Handoff | HAVE | Versioned thread summaries (v0.1.36) keep long computer-use work going across sessions. |
| HandyDandy | HAVE | Thread summaries + `skills/token-budget-advisor` cover session-size notices + structured handoffs. |
| Hermes CoBrowse | SKIP | Spatial multi-window co-browsing canvas is a novelty surface; computer-use covers the automation. |
| Hermes Devin | SKIP | Needs an account (Devin). |
| Hermes Portals | SKIP | Laptop-to-phone camera handoff + Mac gesture control; Mac-only gesture, niche. |
| hermes-project-stewardship | HAVE | Company workspace (`CompanyWorkspaceView.tsx`) covers durable project ownership; bounded initiative is the governance engine. |
| hermes-toolsmith | HAVE | `skills/` dev-tool skills + thread summaries cover local dev tools + reviewed chat handoff. |
| inbox | ADAPT | License MIT (`NousResearch/hermes-labs-plugins` monorepo). Native form: UI view — one read-only view of everything in flight (failed/paused cron, stalled/dropped delegations). |
| injection-range | SKIP | Needs an account; prompt-injection fire drill (testing is covered by `skills/eval-harness`). |
| kimi-code-delegate | SKIP | Fail-closed ACP integration for an external Kimi Code runtime the user doesn't have. |
| local-first-routing | ADAPT | License MIT (`1anter/hermes-research-plugins` monorepo). Native form: server module — pinned local delegation, explicit manual escalation, no fallback. |
| long-conversations | HAVE | Versioned thread summaries (v0.1.36) + `skills/token-budget-advisor` cover handoff briefs + token monitoring. |
| Nexus Recovery Peer | ADAPT | License MIT (`rezaaibox-ui/nexus-recovery-peer`). Native form: skill — bounded peer-model suggestion after repeated tool failure or a failed delegated child. |
| nyx | ADAPT | License MIT (`sixgodgit/nyx`). Native form: server module — local long-term memory with no LLM on the write path (deterministic write path; the memory store itself already exists). |
| Profile Switcher & Handoff | HAVE | Change-bot re-runs the ask on switch (merge `615c5652`; `src/components/AutoPickNote.tsx`). |
| pstack | ADAPT (in part) | License MIT (`Cloeille/pstack`). Native form: skills, PART ONLY — poteto-mode core + playbooks `architect`, `interrogate`, `unslop`, `how`, `swarm`; not the whole stack (see Batch G + Ambiguous: catalog says 17 playbooks here, 22 in the Swarms entry). |
| secret-handoff | ADAPT | License MIT (`aean0x/hermes-secret-handoff`). Native form: server module — ephemeral credential paste, never stored. Distinct from the secure credential cards, which store after a 1Password check (`server/drivers/agents-call.ts`). |
| Sovereign & Stagehands | SKIP | Repo `Peetbog69/hermes-stagehands` exists but has NO license file → no-license-found, skip per rule. Delegation-provider value covered by `skills/team-agent-orchestration`. |

## 🧩 Sub-agents (23)

| Plugin | Bucket | Reason |
|---|---|---|
| Agent Station | SKIP | See-what-each-helper-did + replay edits; value covered by the live-worker panel adapt (Mission Control / Progression / protean-subagent-viewer). |
| Hermes Super Agent | HAVE | Coordinator + worker model: chat stays fast while workers run (Company rooms). |
| Mission Control | ADAPT | License MIT (`rohitdanda/hermes-mission-control`). Native form: UI view — live worker activity, merged into one live-worker panel (Batch C). |
| PUGin | SKIP | Dancing-pug busy indicator; novelty. |
| Radar | SKIP | Cross-profile bot activity; value covered by the live-worker panel adapt. |
| art98 | SKIP | Windows 98 VM novelty. |
| auto-pin | HAVE | Pinning exists (`pinGroupTask` in `src/components/SidebarGroupThreadList.tsx`; `src/components/PinnedCircleThreads.tsx`); auto-pin-all is a settings default, not a build. |
| Flightlog | HAVE | `server/activity.ts` + `GET /api/results/library` (`server/routes/results.ts`) record sessions, subagents and kanban events. |
| hades-coding-workflows | HAVE | Gstack pack `skills/ship-review` + `skills/plan-review` (second-model reviewer) + `skills/tdd-workflow` cover dual-model harness + planning patterns. |
| hermes-herald | ADAPT | License MIT (`bennybuoy/hermes-herald`). Native form: server module — cross-profile agent dispatch, async + SSE completion + multi-turn chat. |
| hermes_otel | SKIP | OTel export needs an OTel backend; none in use; `skills/eval-harness` + activity cover local telemetry. |
| imprint | SKIP | Weekly activity book; novelty digest (Feed covers digests). |
| lean-mode | ADAPT | License MIT (`aoyamari/hermes-lean-mode`). Native form: server module + skill — cheap-model subagent (`quick_run`) + dollar cap + auto-escalation + honest cost receipt. |
| manners-meter | SKIP | Politeness meter; novelty. |
| mob | SKIP | Swarm merge gate for pushes to main; SanRemes has no swarm-to-main flow; safe-apply covers single-agent applies. |
| Panoptes | SKIP | Eye-shaped live station map; visual novelty; value covered by the live-worker panel adapt. |
| Profile Models | HAVE | Model picker + one-click Copilot Free switch (`src/lib/copilot-free.ts`, 10 features #8) cover the model map. |
| Progression | ADAPT | License MIT (`supa-thibaud/hermes-progression`). Native form: UI view — live panel of the focused chat's agent + subagents; merged into the live-worker panel (Batch C). |
| protean-subagent-viewer | ADAPT | License MIT (`aska-digital/protean-subagent-viewer`). Native form: UI view — read-only pane for live + past delegated workers; merged into the live-worker panel (Batch C). |
| Shadow Army | ADAPT | License MIT (`SilentKnight87/shadow-army`). Native form: server module (gate) — a different model family must PASS the exact code before a card closes; flags deleted test assertions. `skills/ship-review` reviews; this gates the close. |
| siemless | SKIP | SIEM telemetry; no SIEM in use; `skills/security-review` covers. |
| telegram-notify | ADAPT | License MIT (`madpower2000/hermes-telegram-notify`). Native form: server module — Telegram lifecycle notifications (turn start / completion / failure) via the existing `custom.telegram` connector. Job-report Telegram delivery exists (`server/jobs-report-delivery.ts`) but not agent lifecycle notices. |
| Web Crawler Spider | SKIP | Spider visualisation novelty. |

## 📋 Task boards (132)

| Plugin | Bucket | Reason |
|---|---|---|
| Agents Hub | SKIP | Needs an account. |
| Boardstate | HAVE | `skills/data-dashboards` + artifacts build live KPI/chart boards from one ask. |
| Bot Dashboard | HAVE | `src/components/company/CompanyWorkspaceView.tsx` + `WorkspaceStatusBar.tsx` (v0.1.37 live status bar). |
| Lazy Plugin | SKIP | Needs an account. |
| Pinned Folders | HAVE | `pinGroupTask` + `src/components/SidebarGroupThreadList.tsx` (pinned chats; folders = groups). |
| Accessible Session List | SKIP | Screen-reader session picker; session switching exists; a11y polish, low value vs cost. |
| ActVox | SKIP | External ActVox workspace service; no SanRemes connector (catalog does not flag it, but it is a third-party workspace). |
| Agent Apps | HAVE | SanRemes artifacts (`build_artifact` in `server/drivers/agents-call.ts`) + `skills/publish-to-netlify`. |
| Agent Galaxy | SKIP | 3D galaxy dashboard; visual novelty. |
| Agent Mixer | ADAPT | License MIT (`Sahil-SS9/hermes-agent-mixer`). Native form: server module — four enforced dials (edits, write-scope globs, per-turn line budget, new-dependency policy). |
| agent-analytics | SKIP | agentanalytics.sh dashboard; value covered by the token/cost dashboard adapt. |
| agent-autocommit | SKIP | Vague "operational nervous system"; auto-commit conflicts with review gates. |
| agent-inception | SKIP | Voxel island game. |
| Alchemy Task | HAVE | `skills/deep-research` + `skills/plan-review` turn messy work into researched tasks. |
| android-emulator | SKIP | Headless Android emulator control; off-mission. |
| Barehand | SKIP | Bare-metal / no-OS machine operation; niche hardware. |
| BenchForge | SKIP | Arduino firmware flight simulator; niche hardware. |
| Board | SKIP | Miro-like shared board; no shared-board need (artifacts + Whiteboard adapt cover). |
| Board Insights | SKIP | Kanban analytics page; value covered by the token/cost dashboard + live-worker panel adapts. |
| BoardLoop | SKIP | ESP32/Arduino code + Wokwi sim; niche hardware. |
| BoardroomList | SKIP | Senior roles at the 500 largest US companies; off-mission (he hunts India DE roles). |
| Chess Coach | SKIP | Game. |
| Chronomancer | SKIP | Shared plan across profiles' kanban; Company rooms cover. |
| Circuit | SKIP | PCB design; niche hardware. |
| Corkboard | SKIP | "Things only you can do" board; value folded into the UNBL0CK adapt (same queue). |
| dashboard-auth-ldap | SKIP | Needs an account (LDAP / Active Directory). |
| Decision Ledger | ADAPT | License MIT (`GeoffP17/hermes-decision-ledger`). Native form: server module + UI view — exact decision receipts, human confirms in a separate terminal; precedent-log folded in. |
| deskrpg | SKIP | DeskRPG virtual offices; platform novelty. |
| Doom | SKIP | Game. |
| Duty Board | SKIP | Waiting conversations / unanswered messages / running turns; value folded into the inbox + UNBL0CK adapts. |
| ESP32 Debug | SKIP | Niche hardware. |
| ETA | ADAPT | License MIT (`FrederickSonsAI/hermes-eta`). Native form: server module — honest finish-time ranges from real run history. |
| Feishu / Lark Dashboard Login | SKIP | Needs an account. |
| FieldKit | SKIP | Offline observation forms; off-mission. |
| GitHub Mentions | SKIP | Needs an account; no SanRemes GitHub connector. |
| Google Calendar Agenda | ADAPT | License MIT (`sanpeita/hermes-calendar-agenda`). Native form: server module + UI view — today's agenda + records what actually happened to each event; user has Google Calendar and the `google_calendar` connector exists. |
| graft | SKIP | Persistent features for Hermes Kanboard; Hermes-specific. |
| HACMDN-Net | SKIP | Decentralized sim; off-mission. |
| Hermagotchi | SKIP | Virtual pets game. |
| Hermes AAC | SKIP | AAC communication boards; accessibility niche, not his need. |
| Hermes Arcade | SKIP | Arcade games. |
| Hermes Arena | SKIP | Pixel-art platform fighter game. |
| Hermes Artifacts | HAVE | SanRemes artifacts (`build_artifact`, `server/drivers/agents-call.ts`). |
| Hermes Lectern | HAVE | `GET /api/results/library` + `server/activity.ts` + `WorkspaceStatusBar` cover "what just changed + notes + tasks". |
| Hermes OTel + Eval Metrics | SKIP | OTel + GPU/energy/CO2 metrics; value covered by the token/cost dashboard adapt; no OTel backend. |
| Hermes Personal Task Manager | HAVE | Company workspace tasks (`CompanyWorkspaceView.tsx`). |
| Hermes Snitchboard | SKIP | Needs an account (OpenSnitch). |
| Hermes Stats | SKIP | Usage dashboard in Oh My Pi style; value covered by the token/cost dashboard adapt. |
| Hermes VNC | HAVE | Computer-use (`server/computer-use/`) covers VNC-driven machines. |
| Hermes Warden | HAVE | Secure Vault + 1Password connector cover credential storage (Bitwarden-specific UI not needed). |
| hermes-continuity-capture | HAVE | `server/activity.ts` + `GET /api/results/library` record lifecycle events. |
| hermes-guide | HAVE | Setup health check + doctor checks (10 features #1; `src/components/SetupHealthCheck.tsx`). |
| hermes-memory-wiki | ADAPT | License MIT (`NousResearch/hermes-official-plugins` monorepo). Native form: UI view — browsable memory wiki (subject pages + daily logs from local session history). |
| hermes-muse | HAVE | This IS Muse's role: goals, research, Feed, memory (Goals tab + `src/components/ActivityFeed.tsx`). |
| hermes-quest | SKIP | Pixel-art RPG view of kanban; platform novelty. |
| hermes-telemetry-dashboard | SKIP | Shared-metrics telemetry viz; value covered by the token/cost dashboard adapt. |
| hermes-workbench | HAVE | Web app (sanremes-web.vercel.app) is the desktop app in a browser. |
| hermes-worker-monitor | HAVE | `WorkspaceStatusBar.tsx` (v0.1.37): blocked cards first, live running state. |
| HermesCRM | SKIP | CRM for Hermes Desktop; off-mission (his CRM need is freelance outreach, covered by email skills, not a Hermes CRM). |
| home-dashboard | SKIP | Personalizable rice-style home widgets; cosmetic; the Company workspace is the home surface. |
| hostbook | SKIP | Home-network machine dashboard; off-mission. |
| Hyperframes | HAVE | `skills/hyperframes` (v0.1.37). |
| IaCGenius Board | SKIP | IaC mission evidence board; niche. |
| idea-board | HAVE | Feed / Ideas tab (`ActivityFeed.tsx` + Ideas) is the nightly board of take-off-your-plate items. |
| identity | HAVE | `SOUL.md` / `MEMORY.md` / `USER.md` editable in Muse; profile switching via change-bot. |
| Igni | SKIP | Card games. |
| internship-scout | ADAPT | License MIT (`aditkole/hermes-internship-scout`). Native form: skill — Greenhouse / Lever / Ashby boards + pre-screen forms for blockers; transfers directly to his full-time DE hunt (same boards, same blockers). |
| kaggle-competitions | SKIP | Kaggle tracking; off-mission. |
| Kanban Empowered | SKIP | Kanban redesign; live-summary value covered by the live-worker panel adapt. |
| Kanban Tenant Labels | SKIP | Multi-tenant card labels; single user. |
| kanban-live-gantt | SKIP | LICENSE CHANGED VERDICT: GPL-3.0 (`ningfangbin/hermes-kanban-live-gantt`) → skip per rule; a clean-room Gantt is a human call (see Ambiguous). |
| lavish-status | SKIP | Status-bar badge for Lavish review pages; Lavish-specific. |
| Letterpress | ADAPT | License MIT (`Dgardenhire/hermes-letterpress`). Native form: skill — PDFs / Word / text → branded deck, one-pager, graphic, audio brief; every number traced to a source passage. |
| Live Artifacts | HAVE | SanRemes artifacts (`build_artifact`). |
| MakeIRL | SKIP | Needs an account; KiCad PCB checks; niche hardware. |
| mFlow | SKIP | Needs an account. |
| mnemosyne-dashboard | SKIP | Mnemosyne-memory-specific dashboard. |
| Model Kombat | SKIP | Head-to-head model fight cards; value covered by the Joust adapt (model race). |
| Monitoring Dashboard | SKIP | Prompt-customizable host-metrics dashboard; value covered by the Ultimate Dashboard adapt. |
| my-github | SKIP | Repo list via gh CLI; no SanRemes GitHub connector; gh CLI already on his machine. |
| Nightshift | SKIP | ML training-run watcher; no ML training runs. |
| numogram | SKIP | ESP32 firmware debug on real hardware; niche hardware. |
| obsidian-memory | SKIP | Obsidian vault browser; no Obsidian vault (memory lives in Muse). |
| Officecraft | SKIP | Pixel-art office; platform novelty. |
| Olympus | HAVE | `CompanyWorkspaceView.tsx` + `WorkspaceStatusBar.tsx` manage all agents on one page. |
| onboard-me | HAVE | `docs/cli-onboarding.md` + `SetupHealthCheck.tsx` cover deep-intake onboarding. |
| Planeja+ | SKIP | Needs an account. |
| pocket-watch | ADAPT | License MIT (`indigokarasu/hermes-pocket-watch-plugin`). Native form: UI view — cron companion: jobs by schedule, health view of run outcomes + consecutive failures. |
| Policy Backtester | ADAPT | License MIT (`noviceadam666/policy-backtester`). Native form: eval — test harness for guardrails: what a rule would break / miss on real work. |
| POW Tracker | SKIP | Proof-of-work time tracking + invoicing; freelance invoicing is not run from a Hermes dashboard; finance skills cover basics. |
| precedent-log | ADAPT | License MIT (`quotumorg/precedent-log`). Native form: server module — a human's answer to a blocked Kanban question saved as a ruling for later workers; folded into the Decision Ledger build. |
| Proactive Continuity | HAVE | Routines + Company workspace + thread summaries keep multi-step work going across turns. |
| Project Command Center | SKIP | Needs an account. |
| PSFN 3D VRM Avatar | SKIP | 3D VTuber avatar overlay; platform novelty. |
| pwn-board | SKIP | Pentest boards; off-mission. |
| RainbowOMMA | SKIP | Mac-only (one Mac, many agents). |
| readonly-guard | ADAPT | License MIT (`mciocchi/hermes-readonly-guard`). Native form: server module — three-mode per-session tool guard (read-only / plan / full); fills the "no safe exploration mode" gap. |
| Rehearsal | SKIP | SQLite customer-merge rehearsal; niche. |
| Reminders Kanban | SKIP | Needs an account (Apple Reminders); Mac/Apple-only. |
| Remoet | SKIP | Needs an account (tech job search board). |
| request-dump-viewer | SKIP | Hermes-internal request-dump inspector; debugging tool, not a user feature. |
| ROM Studio | SKIP | Game maker from a decomp; game. |
| Roomsmith | SKIP | Shared 3D room; novelty. |
| Rung | ADAPT | License MIT (`miguelangeloazevedo/rung`). Native form: server module (gate) — no "done" until the tests you approved pass. |
| safari | SKIP | Mac-only (drives real Safari on macOS). |
| Session Receipts | ADAPT | License MIT (`ryanomara/hermes-plugin-receipts`). Native form: server module — a session / date range / card evidence chain → one self-contained offline HTML document. |
| session-dashboard | ADAPT | License MIT (`tommulkins/hermes-plugin-session-analyzer`). Native form: UI view — per-session analytics (token/cache/cost, tool-call breakdown); merged into the token/cost dashboard (Batch C). |
| ShiftRepair | SKIP | Weekly staff-schedule repair; no staff scheduling. |
| Show Your Work | ADAPT | License MIT (`kenpritchard/show-your-work`). Native form: UI view — evidence board for a change's acceptance criteria (which requirements were actually tested, what imported results say, whether they still match). |
| skill-layers | ADAPT | License MIT (`asimons81/hermes-skill-layers`). Native form: server module — preserve source skills, create writable derivatives, review three-way source updates. |
| SpanWall | SKIP | One Kanban wall for every session across profiles; value covered by the inbox adapt. |
| spectator | HAVE | Versioned thread summaries (v0.1.36) + `GET /api/results/library` cover live session sharing / summaries / branch queries. |
| spotify-desktop | HAVE | Spotify connector covers playback / search / queue; the status-bar mini-player UI itself doesn't exist — human call in Ambiguous if wanted as adapt. |
| stacktree | SKIP | Needs an account. |
| Stash | HAVE | Templates clipboard share (`src/components/ChatMoreMenu.tsx` `shareAsTemplate` + `exportSavedTemplate`; 10 features #6) covers the prompt stash. |
| Styx | SKIP | Needs an account (Tor onion access). |
| Takeover | SKIP | Needs an account (human screen takeover; approval cards + computer-use cover the need). |
| TaskWatch | HAVE | `WorkspaceStatusBar.tsx` + `WorkspaceTerminalDock.tsx` (v0.1.37) cover the background-task watchboard. |
| Telegram Dashboard | SKIP | Needs an account; one pinned Telegram message with state; value folded into the telegram-notify adapt. |
| Thoth | SKIP | Multi-harness federation (Claude Code, Codex, Hermes); SanRemes is one harness. |
| tmux-live | SKIP | Live tmux tab; `WorkspaceTerminalDock` covers terminal watching; tmux-specific. |
| Token Dashboard | ADAPT | License MIT (`Whydiriki700/token-dashboard`). Native form: UI view — live input/output tokens + session cost; merged into the token/cost dashboard (Batch C). |
| Token Speed | ADAPT | License MIT (`shengqiqwq-spec/hermes-token-speed`). Native form: UI view — live token speed + session totals in the status bar; merged into the token/cost dashboard (Batch C). |
| Trophy Room | SKIP | Achievements / gamification; novelty. |
| TwitchBoard | SKIP | Twitch streamer tools; off-mission (no Twitch streaming). |
| vercel-agent-desktop-support | SKIP | Operate Windows apps via the accessibility tree; computer-use covers automation; an a11y-tree backend is a large build. |
| Voice Lab | SKIP | Physical throat-model voice; platform novelty (and the user has no mic). |
| waifu-sprites | SKIP | Video waifu companion; novelty. |
| WrenchBoard | SKIP | Needs an account; circuit-board repair bench; niche hardware. |
| X Bookmarks | SKIP | Needs an account (X API); no X account. |
| yantrikdb-hermes-dashboard | SKIP | YantrikDB-specific memory dashboard. |
| zerofactory | SKIP | Needs an account; 24/7 AI software factory. |

## 🐝 Swarms (16)

| Plugin | Bucket | Reason |
|---|---|---|
| Bot HQ | HAVE | `CompanyWorkspaceView.tsx` + `WorkspaceStatusBar.tsx` (bot status / tasks / alerts on one page). |
| Bot Forge | SKIP | Needs an account. |
| Crew | SKIP | Needs an account. |
| Pixel HQ | SKIP | Needs an account; pixel office. |
| WP Website Manager | SKIP | Needs an account (WordPress). |
| Eigen | SKIP | Graph-Laplacian spectral partitioner for multi-agent comms; research-grade, no fleet network to partition. |
| fleet-policy | SKIP | Admin pinning of provider/model per role; enterprise admin; the governance audit covers the visibility. |
| Fleetkeep import review | SKIP | Needs an account; vehicle CSV. |
| fusion | ADAPT | License MIT (`BoredSexyJordan/hermes-fusion`). Native form: server module — multi-model fusion router (Frontier → Middle → … tiers across installed harnesses); extends the free-model chain (`server/drivers/openrouter-free.ts` + `server/drivers/circuit-breaker.ts`) with tiered routing + usage-threshold switching. |
| Hermes Fleet Connector | SKIP | Needs an account (phone pairing). |
| Hermes Sysadmin · Active Directory | SKIP | Needs an account; enterprise Windows/AD RMM. |
| iowap | SKIP | Fleet control pane/page; value covered by the live-worker panel adapt. |
| Pit Crew | SKIP | Car agent; off-mission. |
| protean-model-sync | ADAPT | License MIT (`aska-digital/protean-model-sync`). Native form: server module — fleet-wide provider + model presets (CLI + Desktop). |
| pstack for Hermes | ADAPT | License MIT (`khaeransori/pstack-hermes`). Same build as the Delegate pstack entry (Batch G); counted once in the build list. Note: the catalog says 22 playbooks here vs 17 in the Delegate entry. |
| Puppetmaster Learn | SKIP | Turns a Puppetmaster swarm into a skill; Puppetmaster-specific. |

## 🎛️ Orchestrate (9)

| Plugin | Bucket | Reason |
|---|---|---|
| Delegation Scout | SKIP | Repo `vdimarco/hermes-delegation-scout` exists but has NO license file → no-license-found, skip per rule. Router value covered by the decider adapt. |
| Fleet Control | ADAPT | License MIT (`driptothebone/fleet-control`). Native form: server module — change all bots' models from phone (control surface is a human call — see Ambiguous). |
| Hermes Superagent | HAVE | Coordinator routes jobs to workers and keeps them on goal (Company rooms). |
| Hermes Whiteboard | ADAPT | License MIT (`Adolanium/hermes-whiteboard`). Native form: skill — turn notes into groups, owners, actions. |
| Vibe Relay | SKIP | Repo `trenthalden/vibe-relay` exists but has NO license file → no-license-found, skip per rule. Usage-switch value folded into the fusion adapt as original design. |
| Front Desk | SKIP | Escalations from agents; value folded into the inbox + UNBL0CK adapts. |
| Hermes Issue Orchestrator | SKIP | GitHub issues as a task queue; no SanRemes GitHub connector. |
| kujo-hermes | HAVE | Gstack pack `skills/ship-review` + `skills/plan-review` + approval cards + `GET /api/results/library` cover engineering tools + human approvals + receipts. |
| macOS Keychain | SKIP | Needs an account; Mac-only. |

## ✅ Review (19)

| Plugin | Bucket | Reason |
|---|---|---|
| Calling Mom | SKIP | Cheap model first, stronger when stuck; value covered by the lean-mode adapt. |
| Joust | ADAPT | License MIT (`mrnetwork0001/Joust`). Native form: skill/eval — helpers race, only the best kept (model-race anchor; arena-skill skipped — no license). |
| Multiverse | SKIP | Races tries, keeps the one that passes; value covered by the Joust adapt. |
| Security Review | HAVE | `skills/security-review` + `skills/security-scan` + `skills/agent-security-hardening`. |
| Standing | ADAPT | License MIT (`percyhendrux123-prog/hermes-standing`). Native form: server module — workers earn trust before acting alone (trust tiers); fills a real Layer C gap (no trust tiers exist). |
| Agent Checkpoint | ADAPT | License MIT (`mbgulden/agent-checkpoint`). Native form: server module — durable progress checkpoints at 50% / 80% of a run's budget; fills a real long-run gap. |
| AgentTrust Seal | ADAPT | License MIT (`Syrup-Labs-AI/hermes-agenttrust-seal`). Native form: server module — seal a file, verify later; proves a handoff wasn't changed. |
| audit-lens | SKIP | Smart-contract audit; off-mission. |
| gogogoogle | SKIP | Needs an account (Antigravity). |
| Hermes Pilot | SKIP | Needs an account (drive the agent from phone/tablet). |
| Life Manager | HAVE | Goals tab + memory cover commitments + habit streaks + pre-turn board. |
| lithermes | HAVE | Gstack pack `skills/plan-review` + `skills/ship-review` + `skills/tdd-workflow` cover plan / build-with-tests / review / handoff. |
| MarketRadar | SKIP | Needs an account (hiring-activity monitor). |
| repager | HAVE | `skills/awwwards-audit` + `skills/webapp-testing` + `skills/verification-loop` cover the evidence-bound design lab + browser checks + review handoffs. |
| rubal-oracle | HAVE | Goals tab covers "say a goal with a deadline". |
| Selenite | ADAPT | License MIT (`KyaniteLabs/selenite`). Native form: skill/eval — friction test: "does this step, wait or check earn its cost to you?", applied to steps handed to a person. |
| ShipFrame | HAVE | Gstack pack (`plan-review` / `ship-review`) + `skills/tdd-workflow` + `skills/verified-build` cover the plan / prove / ship flow. |
| storm-fusion-research | HAVE | `skills/council` + `skills/deep-research` cover human-gated perspective-panel research. |
| WeightScope | SKIP | safetensors checkpoint inspector; off-mission. |

## 💬 Team chat (23)

| Plugin | Bucket | Reason |
|---|---|---|
| Cabinet | HAVE | `skills/team-builder` + `src/components/company/CompanyWizard.tsx` ("smallest setup for the job"). |
| Chalk | SKIP | Chalkboard explanations; visual novelty (chat explains already). |
| Dead Drop | SKIP | Bots message each other across teams; value covered by the hermes-herald adapt. |
| Gemini Live | SKIP | Voice talk; user has no mic/camera. |
| Passkey Gate | ADAPT | License MIT (`codepilots/hermes-plugin-passkey-gate`). Native form: server module — approve risky actions on phone with passkey. |
| agora | HAVE | `skills/team-agent-orchestration` + Company rooms cover a self-driving multi-agent dev team. |
| Artil | SKIP | Needs an account. |
| Costory FinOps Agent | SKIP | Needs an account. |
| G.I.M.F. | SKIP | Catalog gives no description beyond the name; unverifiable — see Ambiguous. |
| Hermes Agent Squads Hub | HAVE | `CompanyWorkspaceView.tsx` + `WorkspaceStatusBar.tsx` cover the squads list + cron + alerts. |
| Hermes Multiplayer | SKIP | Multi-user Hermes; SanRemes is single-user. |
| Hypotize | SKIP | Needs an account. |
| local-mcp | SKIP | Mac-only (Mac apps via the LMCP app). |
| lumberroom | SKIP | Needs an account (memory provider). |
| Maven Bio | SKIP | Needs an account (biopharma). |
| Memory Bridge | ADAPT | License MIT (`summero/memory-bridge`). Native form: server module — read-only, permission-aware search over an operator-approved folder of shared Markdown notes. |
| Penguin | ADAPT | License MIT (`Crystal32378/hermes-penguin`). Native form: skill — deterministic IANA conversions + whole-meeting overlap windows. |
| prize-radar | SKIP | Hackathon/bounty scout; off-mission (he hunts jobs, not hackathons). |
| Steward | HAVE | Muse's own role + Goals tab + Feed cover chief-of-staff triage. |
| Topoi | HAVE | `src/components/SidebarGroupThreadList.tsx` groups chats into topics. |
| UNBL0CK | ADAPT | License MIT (`KyaniteLabs/unbl0ck`). Native form: UI view — one queue of what's blocked on you (live prompts, pairing requests, cards, chats, agent-filed items); Corkboard / Duty Board / Front Desk value folded in. |
| while.sh | SKIP | Needs an account. |
| withHuman | ADAPT | License Apache-2.0 (`withHumanAI/withHuman`; self-hostable, no account needed). Native form: server module — approval pipelines (auto / deny / ask by tool + args) + review queue + escalation; the native fix for the real gap that `ask` falls through to execution in `server/drivers/agents-call.ts`. Built as original SanRemes code; the Go service itself is NOT run. |

## ⚙️ Workers (15)

| Plugin | Bucket | Reason |
|---|---|---|
| Helm | HAVE | `CompanyWorkspaceView.tsx` is the home page with crew status + open work. |
| Operations | SKIP | Needs an account. |
| SessionCrew | HAVE | Sidebar + `GET /api/results/library` + Company workspace cover browsing chats/projects across profiles. |
| Shadow | ADAPT | License MIT (`salch-cred/shadow`). Native form: eval — test a second model on your real prompts (live A/B; gstack evals are offline fixtures). |
| Ultimate Dashboard | ADAPT | License MIT (`Yazeed-A-H/Ultimate-Dashboard`). Native form: UI view — 16-card dashboard shell (approvals, jobs, usage, activity) hosting the inbox + cost-dashboard adapts. |
| Adaptive Inference Routing | SKIP | Needs an Adaptive Inference gateway; none exists in SanRemes. |
| Barrier Shield | SKIP | Control-Barrier-Function / Lyapunov QP shield is research-grade machinery disproportionate to the need; the safety floor (`server/safety-floor.ts`) + Layer C cover practical damping, and it fills none of the four real governance gaps (Windows-inert floor, computer-use bypass, ask fallthrough, per-server MCP). |
| hermes-compute-priority | SKIP | Hermes TUI-gateway process model; no equivalent in SanRemes. |
| Inbox | SKIP | Needs an account; desktop Inbox pane; value covered by the Delegate inbox adapt. |
| Mailbridge | SKIP | Needs an account; POP/EML migration; off-mission. |
| Muster | SKIP | See-what-helpers-are-doing; value covered by the live-worker panel adapt. |
| prompt-queue | ADAPT | License MIT (`vectorforge22/prompt-queue`). Native form: UI view — kanban prompt queue; Play drains cards into per-card target modes. |
| Spanish Top Tech Companies | SKIP | Needs an account; Spain jobs. |
| Threadpacket | SKIP | Needs an account. |
| Workbench Link | HAVE | Git worktrees + `vm_exec` + computer-use cover routing tools to one Linux/Docker project worker. |

## Adapt set — the final build list (52 adapt rows → 45 builds)

Batches of ~6–7 builds each, highest value first. Merged rows count once in the build list; the folded-in rows are named so nothing is built twice. Every build is original SanRemes code (skill / server module / UI view / eval) — patterns only, never copied plugin code.

### Batch A — "Needs-you" surfaces (highest value)

| # | Build (covers) | Value |
|---|---|---|
| A1 | **inbox** (Delegate) — UI view | One read-only view of everything in flight: failed/paused cron, stalled delegations. The single biggest visibility gap. |
| A2 | **UNBL0CK** (Team chat) — UI view; folds in Corkboard, Duty Board, Front Desk | One queue of what's blocked on you — the "things only you can move" list, live instead of manual. |
| A3 | **Waypoint** (Delegate) — server module + status-bar widget | Who waits on what, with reminders; closes the loop on delegated work. |
| A4 | **Decision Ledger** (Task boards) — server module + UI view; folds in precedent-log | Decision receipts a human confirms; rulings get reused instead of re-asked. |
| A5 | **Rung** (Task boards) — server module (gate) | No "done" until the tests you approved pass; stops premature completion. |
| A6 | **Delegation Gate** (Delegate) — server module | Ask a person before spawning subagents; the human gate on delegation. |
| A7 | **withHuman** (Team chat, Apache-2.0) — server module | Approval pipelines + review queue; the native fix for the real gap that `ask` falls through to execution in `server/drivers/agents-call.ts`. |

### Batch B — Governance hardening (fills verified real gaps)

| # | Build (covers) | Value |
|---|---|---|
| B1 | **Standing** (Review) — server module | Trust tiers: workers earn trust before acting alone. No trust tiers exist in Layer C today. |
| B2 | **Agent Checkpoint** (Review) — server module | Durable checkpoints at 50% / 80% of a run's budget; long runs stop losing work. |
| B3 | **AgentTrust Seal** (Review) — server module | Sealed handoffs provably unchanged between agents. |
| B4 | **readonly-guard** (Task boards) — server module | Read-only / plan modes per session; safe exploration without a full governance rewrite. |
| B5 | **Policy Backtester** (Task boards) — eval | What a guardrail rule would break / miss on real work; keeps the floor + Layer C honest. |
| B6 | **Agent Mixer** (Task boards) — server module | Four enforced dials on how much a coding agent may change (edits, scope globs, line budget, deps). |
| B7 | **Shadow Army** (Sub-agents) — server module (gate) | A different model family must PASS the code before a card closes; `ship-review` reviews, this gates. |

### Batch C — Visibility: workers, cost, evidence

| # | Build (covers) | Value |
|---|---|---|
| C1 | **Live worker panel** (Mission Control + Progression + protean-subagent-viewer) — UI view extending `WorkspaceStatusBar` | Live view of what every helper is doing, beyond the v0.1.37 status bar. |
| C2 | **Token/cost dashboard** (session-dashboard + Token Dashboard + Token Speed) — UI view | Live tokens, session cost, token speed in one place; `skills/cost-tracking` + `token-budget-advisor` are skills, not a dashboard. |
| C3 | **ETA** (Task boards) — server module | Honest finish-time ranges from real run history. |
| C4 | **Session Receipts** (Task boards) — server module | One self-contained offline HTML evidence doc per session / date range / card. |
| C5 | **Show Your Work** (Task boards) — UI view | Evidence board for acceptance criteria: what was actually tested. |
| C6 | **Ultimate Dashboard** (Workers) — UI view | 16-card shell (approvals, jobs, usage, activity) hosting the inbox + cost-dashboard adapts. |
| C7 | **pocket-watch** (Task boards) — UI view | Cron health: jobs by schedule, run outcomes, consecutive failures. |

### Batch D — Cost routing + evals

| # | Build (covers) | Value |
|---|---|---|
| D1 | **lean-mode** (Sub-agents) — server module + skill | Cheap-model subagent + dollar cap + auto-escalation + honest cost receipt; extends the free-tier mode. |
| D2 | **Shadow** (Workers) — eval | Test a second model on real prompts (live A/B; gstack evals are offline fixtures). |
| D3 | **Joust** (Review) — skill/eval | Helpers race, only the best kept; the model-race anchor (arena-skill skipped — no license). |
| D4 | **fusion** (Swarms) — server module | Tiered multi-model fusion router over the free-model chain; includes usage-threshold switching (Vibe Relay skipped — no license). |
| D5 | **decider** (Delegate) — server module | System-1 auto-router; the Polytropos router core (does not exist yet at base). |
| D6 | **secret-handoff** (Delegate) — server module | Ephemeral credential paste, never stored — for one-time secrets the secure cards shouldn't keep. |

### Batch E — Comms + memory

| # | Build (covers) | Value |
|---|---|---|
| E1 | **telegram-notify** (Sub-agents) — server module | Telegram lifecycle notifications (turn start / completion / failure) via the existing connector; Telegram Dashboard value folded in. |
| E2 | **hermes-herald** (Sub-agents) — server module | Cross-profile agent dispatch (async + SSE + multi-turn); Dead Drop value folded in. |
| E3 | **nyx** (Delegate) — server module | Local long-term memory with no LLM on the write path (deterministic write path). |
| E4 | **Memory Bridge** (Team chat) — server module | Read-only, permission-aware search over a shared Markdown-notes folder. |
| E5 | **hermes-memory-wiki** (Task boards) — UI view | Browsable memory wiki (subject pages + daily logs). |
| E6 | **Passkey Gate** (Team chat) — server module | Approve risky actions on phone with passkey. |

### Batch F — Job hunt + planning

| # | Build (covers) | Value |
|---|---|---|
| F1 | **internship-scout** (Task boards) — skill | Greenhouse / Lever / Ashby boards + form-blocker pre-screen; transfers directly to his full-time DE hunt. |
| F2 | **Google Calendar Agenda** (Task boards) — server module + UI view | Today's agenda + what actually happened to each event; connector already exists. |
| F3 | **Hermes Whiteboard** (Orchestrate) — skill | Notes → groups, owners, actions. |
| F4 | **prompt-queue** (Workers) — UI view | Kanban prompt queue; Play drains cards into sessions. |
| F5 | **Penguin** (Team chat) — skill | Deterministic IANA conversions + meeting overlap windows. |
| F6 | **Fleet Control** (Orchestrate) — server module | Change all bots' models from phone. |

### Batch G — Rigor + platform

| # | Build (covers) | Value |
|---|---|---|
| G1 | **pstack, in part** (Delegate + Swarms duplicate) — skills | Poteto-mode core + playbooks `architect`, `interrogate`, `unslop`, `how`, `swarm` only. NOT the whole 17/22-playbook stack and NOT the 46 other skills — that does not fit one small skill; the rest stays unbuilt unless a human expands the scope. |
| G2 | **protean-model-sync** (Swarms) — server module | Fleet-wide provider + model presets. |
| G3 | **local-first-routing** (Delegate) — server module | Pinned local delegation, explicit manual escalation, no fallback. |
| G4 | **Nexus Recovery Peer** (Delegate) — skill | Bounded peer-model suggestion after repeated failure. |
| G5 | **skill-layers** (Task boards) — server module | Writable skill derivatives + three-way source updates, for the 119-skill library. |
| G6 | **Letterpress** (Task boards) — skill | Docs → branded deck / one-pager / graphic / audio brief, numbers traced to sources. |

## License findings that changed a verdict

All 52 adapt rows were license-checked (GitHub API `/license` endpoint, 2026-12-03; withHuman verified on its repo page). 50× MIT, 1× Apache-2.0 (withHuman), 1× MIT via the catalog's install-from-Git URL (Letterpress). Five findings changed a verdict from the report's top-candidate list:

| Plugin | Found | Effect |
|---|---|---|
| kanban-live-gantt | GPL-3.0 (`ningfangbin/hermes-kanban-live-gantt`) | ADAPT → SKIP. GPL is excluded per rule; a clean-room Gantt is a human call (see Ambiguous). |
| arena-skill | Repo exists, NO license file (`J182Razor/hermes-arena-skill`) | ADAPT → SKIP. Model-race anchor moves to Joust (MIT). |
| Sovereign & Stagehands | Repo exists, NO license file (`Peetbog69/hermes-stagehands`) | ADAPT → SKIP (context janitor dropped). |
| Delegation Scout | Repo exists, NO license file (`vdimarco/hermes-delegation-scout`) | ADAPT → SKIP. Router anchor stays decider (MIT). |
| Vibe Relay | Repo exists, NO license file (`trenthalden/vibe-relay`) | ADAPT → SKIP. Usage-switch folded into fusion as original design. |
| withHuman | Apache-2.0 (`withHumanAI/withHuman`, self-hostable) — NOT proprietary | Stays ADAPT, but as a native server module; the Go service itself is not run. The docs site's hosted plan (billing/seats) is a paid tier, not the plugin's license. |
| pstack | MIT confirmed (`Cloeille/pstack`); Swarms fork `khaeransori/pstack-hermes` also MIT | Stays ADAPT (in part). Catalog discrepancy noted: 17 playbooks (Delegate entry) vs 22 (Swarms entry). |

No adapt row is "license unverified": every adapt license was returned by the API or read off the repo page.

## Ambiguous / needs a human call

1. **G.I.M.F.** (Team chat) — the catalog gives no description beyond the name. Skipped as unverifiable; a human look at `grokbot-staff` is needed before any verdict.
2. **pstack playbook scope** — Delegate entry says 17 playbooks, Swarms entry says 22 (poteto-mode). Mapped as adapt-in-part (poteto-mode core + `architect`, `interrogate`, `unslop`, `how`, `swarm`). Human call: confirm that subset, or name a different one.
3. **kanban-live-gantt (GPL-3.0)** — skipped per rule. Human call: build a clean-room Gantt from the idea (not the code), or leave it out.
4. **No-license repos** (arena-skill, Sovereign & Stagehands, Delegation Scout, Vibe Relay) — skipped per rule. Human call: ask the authors for a license, or build clean-room equivalents (race / janitor / learning router / usage-switch are already covered by Joust / fusion / decider as noted).
5. **withHuman: native build vs self-host** — the Apache-2.0 repo is self-hostable (single Docker binary), but the map builds the pattern natively in SanRemes governance instead of running a second service. Human call: confirm native-only; the hosted tier's extras (audit log, AI judge, MCP gateway, phone notifications, SSO) are NOT in the build.
6. **spotify-desktop** — marked already-have via the Spotify connector (playback/search/queue exist); the status-bar mini-player UI itself doesn't exist. Human call: build the mini-player as a small adapt, or leave it.
7. **Fleet Control control surface** (Orchestrate) — changing bots' models from phone needs a phone path decision (Telegram vs phone-connection). Buildable; human call on which surface.
8. **ActVox** — the catalog does not flag it "needs an account", but it is an external workspace service with no SanRemes connector. Skipped; confirm no interest.
9. **Hermes Whiteboard priority** (Batch F) — notes → actions overlaps meeting-note handling; lowest-priority adapt; human call to keep or drop it from the build list.
10. **Governance gaps NOT covered by any plugin in this map** — the Windows-inert floor (gap 1) and the computer-use `run_command` bypass (gap 2) have no Hermes plugin that fixes them; they need native SanRemes fixes (a Windows floor implementation, floor checks in the computer-use path) outside this plugin map. Flagged here so the build agent doesn't assume the adapt set closes them.
