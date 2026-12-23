# vscode-extension notes

## The contract this extension relies on

- `POST {base}/hooks/api/bots/<botId>/messages`, `Authorization: Bearer bak_…`,
  JSON `{message, thread?, wait?}` (wait in seconds, max 300). See
  `server/bot-api-host.ts` and `shared/bot-api.ts`.
- `200 {reply, thread}`; `202 {thread, status: "working" | "needs_approval"}`;
  `401` bad key, `403` API off / not allowed, `404` no such bot/thread,
  `409` busy, `429` 10 calls a minute, `502` could not answer.
- `GET` the same URL with `?thread=<id>` reads a thread back. A GET with no
  thread answers 404 "no such thread" once the key and API are good — the
  probe treats any HTTP answer as "server up", a refused connection as down.
- The Bot API listens on the webhook receiver port (`:8800` on a laptop),
  not the app port (`:8799`).
- Approvals are answered over the Bot API since v0.4.0:
  `GET /hooks/api/bots/<botId>/approvals` lists them and
  `POST /hooks/api/bots/<botId>/approvals/<requestId>` answers one
  (owner key only; see `server/routes/bot-api-extended.ts`). The desktop
  app answers them the same way over `POST /api/bots/:botId/respond`.
- There is no streaming and no model field: replies arrive whole, and the
  model is the bot's own setting in the desktop app.
- A key acting as the owner runs the bot at its own level with its file and
  shell tools (`botApiThread()` in `server/index.ts` is false for owner
  threads, so the `bot-api-fence.ts` confinement does not apply). A fenced
  key can only answer from what the bot already knows; the panel detects
  that refusal text and says so.

## What version 2 adds over the chat-only version 1

- `src/context.ts`: @-mentions, open-file/selection attachment, Problems
  diagnostics, the message footer that tells the bot the
  ` ```edit:path ` / ` ```shell ` block formats.
- `src/changes.ts`: workspace snapshots, change detection, checkpoints and
  restore. Binary and oversize files are tracked by hash only and never
  restored.
- `src/edits.ts`: parsing of ` ```edit:path ` and ` ```shell ` blocks.
- `src/slash.ts`: the panel's slash commands.
- `src/sessions.ts`: session history in globalState (max 20 sessions, 200
  entries each), tagged with the bot ID so switching bots does not resume
  another bot's thread.
- The provider snapshots the workspace before each turn and diffs it after;
  checkpoints live in globalState (max 8 per thread). Shell commands run
  only on a click, in the one reused terminal named SanRemes, via a temp
  script file whose output streams into the panel live from a temp log
  file; both are deleted after. Shell blocks labelled `shell`, `bash`,
  `sh`, `zsh`, `powershell` or `pwsh` each run in their own shell.

## What version 3 adds over version 2

- `src/permissions.ts`: permission modes `ask` / `always` / `full`
  (Claude Code `default` / `acceptEdits` / `bypassPermissions`). Ask =
  every edit/shell asks first; Always allow = edits auto-apply inside the
  workspace, shell still asks; Full control = edits and shell auto-run with
  a warning banner, and a destructive-shell deny list (recursive deletes,
  disk formats, `git push --force` / `reset --hard`, `DROP TABLE`) still
  asks in every mode. Persisted per workspace in workspaceState, default
  Ask. The mode is also sent to the bot in the message footer.
- `src/documents.ts` + `src/documents-io.ts`: local document work — DOCX via `docx`, PDF via
  `pdf-lib`, DOCX text via `mammoth`, PDF text via `pdf2json` (a fork of pdf.js ported to Node,
  no DOM). Make a PDF/DOCX from the chat, DOCX↔PDF conversion, edit-as-text round trip
  (extract → edit in VS Code → regenerate). Words survive; layout, fonts and images do not.
  Legacy `.doc` is refused plainly (needs LibreOffice). The bot's own filegen tools
  (`filegen_document` / `filegen_pdf` / `filegen_presentation`) are taught in the message
  footer; the panel offers Open on generated `.pdf` / `.docx` / `.pptx` paths in replies
  (PDF opens in VS Code; Word/PowerPoint files are shown in the file manager — VS Code has
  no built-in editor for them). **documents.ts itself imports nothing heavy: the libraries
  live in documents-io.ts, loaded by dynamic import at first use. pdfjs-dist was removed
  in 0.3.1 because its legacy build read DOMMatrix at module scope and crashed activation
  in 0.3.0 (the extension host is DOM-free Node, so `activate()` never ran and the chat
  view showed "no data provider registered"). Any library that touches a browser global at
  load time will do the same — keep heavy modules behind a dynamic import and prove it
  with the DOM-free load test in documents.test.ts.**
- `src/video.ts`: video analysis, honest subset. The panel copies a picked
  video into `<workspace>/sanremes-videos/`, reads duration/size with
  ffprobe and extracts up to 4 keyframes with ffmpeg (both need ffmpeg on
  PATH), shows the frames in the panel, and briefs the bot with the facts
  and the path. The bot cannot see the frames and there is no transcript:
  **there is no Bot API upload route** (`server/bot-api-host.ts` accepts
  text-only `{message, thread?, wait?}`) and no turn transcription tool
  (Whisper lives only in `server/meetings/speech.ts`). Building either is a
  server change for its own verified turn — recorded as a gap, not built
  here. Vision is engine-dependent (Copilot ACP accepts image input, but
  images only enter a turn via message attachments, which the Bot API
  defuses).

## What version 3.3 adds: Direct mode (no desktop app)

- `src/directApi.ts`: the API-key providers — Groq, OpenAI, DeepSeek,
  xAI Grok and Mistral over OpenAI-compatible chat completions, Gemini
  over `generateContent`, Claude over the Messages API. (The full
  eight-provider table and the model IDs are under "What version 3.4
  changes" below.)
  `DirectKeyStore` keeps one key per provider in SecretStorage
  (`sanremes.directKey.<provider>`); keys are masked to the last 4
  characters for display and never logged. Error mapping distinguishes a
  bad key (401), a rate limit (429), an unreachable server and a bad
  request. `sendDirectMessage` is the one entry point for the key
  providers; Copilot never takes a `DirectConfig` (no key exists for it).
- `src/copilotChat.ts`: GitHub Copilot through `vscode.lm`
  (`selectChatModels({ vendor: "copilot" })`, `LanguageModelChat`).
  No key, no CLI, no device code — VS Code owns the GitHub session.
  The module never imports "vscode": it works through minimal structural
  interfaces and the caller builds the real `LanguageModelChatMessage`
  values, so plain-Node tests can pass a fake language-model API. The LM
  API has no system role, so the system prompt is folded into the first
  user message by `toCopilotMessages` in `extension.ts`. `selectChatModels`
  stabilized in VS Code 1.90, so `engines` is `^1.90.0` and Copilot mode
  degrades gracefully below that (plain message, never a crash).
- Mode toggle: `sanremes.chatMode` in workspaceState (`bot` / `direct`),
  provider in `sanremes.directProvider`, model per provider in
  `sanremes.directModels`. Bot API mode behaviour is unchanged. Sessions
  are tagged `direct:<provider>` in Direct mode, so switching modes never
  resumes the other mode's chat. Direct turns reuse the local context
  assembly (`composeDirectMessages` in `context.ts`), the edit/shell block
  parsing and the permission-mode gates; the Bot API's document tools and
  server-side approvals do not exist in Direct mode, and the panel says so
  where it matters (`DIRECT_VIDEO_LIMIT_NOTE`, the `/doc` route for video
  documents). `scripts/verify-live.mts` covers Bot API flows only and is
  unaffected — it does not import `extension.ts`.

## What version 3.4 changes: chat-first Direct mode, Alpme-style

- The 0.3.3 Direct mode worked but hid providers behind a note and a key
  icon — the user had to hunt for them. 0.3.4 rebuilds the panel around
  the composer bar: a **work-mode picker** (Chat / Plan / Build) and a
  **model picker** (one dropdown, all models grouped by provider, each
  group labelled with its status — key set / needs key / signed in).
  Picking a provider without a key shows its key field **inline in the
  panel**, with the page that issues the key; Copilot shows its sign-in
  state instead of a key field. The setup screen still offers both paths
  up front (Bot API key + bot ID; Direct with all eight provider buttons,
  each running `sanremes.setupDirect` with the provider id as the arg).
  The header toggle stays a segmented control showing both labels
  (`Bot API / Direct`) with the active one highlighted; `SanRemes: Switch
  Chat Mode` is unchanged.
- Providers (`src/directApi.ts`): Groq, Gemini and OpenAI, Claude over the
  Messages API (`sendAnthropic`, `x-api-key` + `anthropic-version:
  2023-06-01`, `max_tokens` 8192, text-block assembly), DeepSeek, xAI
  Grok and Mistral over OpenAI-compatible chat completions, Copilot over
  `vscode.lm`. Provider ids are `groq`, `gemini`, `openai`, `anthropic`,
  `deepseek`, `xai`, `mistral`, `copilot` — the setup screen and the
  picker must pass these ids, not display names. Model IDs were verified
  against each provider's docs on 2026-11-29 (defaults: Groq
  `openai/gpt-oss-120b`, Gemini `gemini-3.8-flash`, OpenAI `gpt-6-luna`,
  Claude `claude-sonnet-5`, DeepSeek `deepseek-chat`, xAI `grok-4.7`,
  Mistral `mistral-large-4`). `RETIRED_DIRECT_MODELS` holds ids that
  stopped answering (Groq Llama models enterprise-only 2026-08-16,
  Gemini 2.0/2.5, Claude Sonnet 4.5); a stored retired model falls back
  to the provider default instead of failing every turn.
- Modes (`src/context.ts`): `WorkMode = "chat" | "plan" | "build"`,
  persisted per workspace in `sanremes.workMode`, default Build. Each
  mode has its own system prompt (`DIRECT_SYSTEM_PROMPTS`); the
  edit-format note only goes out in Build mode. Chat never applies
  anything and shows no Apply/Run buttons; Plan offers Apply/Run buttons
  but never auto-applies; only Build auto-applies behind the permission
  gates. `setWorkMode` / `togglePlan` / `/chat` / `/plan` / `/build`
  all route through the same host method, which starts a fresh session.
  Sessions are tagged `direct:<provider>:<mode>` and
  `bot:<botId>:<mode>`, with a legacy-tag fallback so sessions filed
  before modes still resume once.
- Deliberately NOT built: video/image generation from chat (Alpme has
  it; it needs paid image/video APIs). The panel still briefs the bot on
  video keyframes as before.
- Command messages from the panel carry an optional `arg`, passed through
  by the host to `executeCommand`. `src/webview.test.ts` pins the panel
  copy, the toggle segments, the composer bar, the model picker grouping
  and status, the inline key form and the Copilot setup.

## What version 3.5 changes: provider model-ID corrections

- Claude default `claude-sonnet-5-5` was unverified and is replaced by the
  canonical `claude-sonnet-5` (Anthropic's model-IDs docs); alternate
  `claude-opus-4-8` confirmed. Every other default and alternate was
  re-verified against the provider's own docs on 2026-11-29: Groq
  `openai/gpt-oss-120b` / `gpt-oss-20b`, Gemini `gemini-3.8-flash` /
  `gemini-3.5-flash-lite` / `gemini-4-neon`, OpenAI `gpt-6-luna` /
  `gpt-4o-mini`, DeepSeek `deepseek-chat` / `deepseek-reasoner` /
  `deepseek-v4-pro`, xAI `grok-4.7` / `grok-4.3`, Mistral
  `mistral-large-4` / `mistral-small-latest`.
- `gemini-2.5-flash-lite` removed from `RETIRED_DIRECT_MODELS`: Google
  says it is not deprecated and remains available through the API until
  further notice. Gemini 2.0 retirement date corrected to 2026-06-01
  (was 2026-02-13). The other retirement dates in the retired-models
  comment were verified the same day: Groq Llama enterprise-only
  2026-08-16, Gemini 2.5 Pro/Flash 2026-12-01, Claude Sonnet 4.5
  2026-11-30, GPT-4o/GPT-4o mini on the OpenAI API until 2027-01-14.

## What version 4 adds: the Hub view (twelve desktop surfaces)

- `src/botApi.ts`: the desktop Hub client — approvals, systems/presets,
  needs-you, connected apps, image generation, bot management, memory/goals/
  artifacts, usage, vision, motion video, Job Bot, saved steps and computer
  frames — all over the owner key. A 404/501/502 from one of these routes
  maps to `needs_newer_server` (`isNeedsNewerServer`), because the desktop
  at v0.1.12 has none of them; the chat message routes keep their own 404
  mapping (`no_such_bot`). Image 409 maps to `{needsDownload: true}` with
  the model and download URL, not an error.
- `src/hubView.ts` (no vscode import, plain-Node testable) + `src/hub.ts`
  (host): one Hub view (`sanremes.hub`) with twelve tabs, one per surface.
  Approvals answer allow/deny/answer with an optional message and an
  always-allow checkbox; apps authorise in the browser via
  `vscode.env.openExternal`; generated images/videos save through the
  workspace save dialog; goals add/done/pause/resume; Job Bot is read-first
  with pause/resume/stop; Computer Use is view-only. Usage groups by
  bot/model/day/channel and shows "unknown" for old rows without inventing
  per-channel numbers. Vision takes a picked image file only — VS Code has
  no stable screenshot API — and the 363 MB model download is an explicit
  click. Every section shows the same "Needs a newer desktop server" state
  when its route is absent.
- `src/design.ts`: the shared stylesheet (VS Code theme variables, hub
  state classes) imported by both `webview.ts` and `hubView.ts`.
- `package.json`: version 0.4.0, `sanremes.hub` view (`"type": "webview"`,
  `onView:sanremes.hub`), `sanremes.openHub` / `sanremes.refreshHub`.
- `npm test`: 145 tests (was 117), including `src/desktop.test.ts` (every
  new route against a fake contract server) and `src/hub.test.ts`.
  `scripts/verify-live.mts`: 16 new Hub checks against an in-process fake
  contract server, plus the missing-route → needs_newer_server check.

## What version 5 adds: providers, streaming, sessions, feedback, rules, images, MCP, templates, autocomplete, Phase 4

- `src/providers.ts`: the Provider interface (`sendMessage`, `listModels`, `stream?`, `testConnection`) and `directProviderAdapter` over `src/directApi.ts`. Sixteen Direct providers: the original eight plus OpenRouter, Ollama (localhost:11434, no key), LM Studio (localhost:1234, no key), generic OpenAI-compatible endpoint, Together AI, Fireworks, Azure OpenAI, Bedrock and Vertex AI. Bedrock has a sender and SigV4 but is NOT wired into the panel (no secret-key storage or region setting yet); Vertex AI has no sender (needs a service-account JWT→OAuth2 exchange). The panel says "not wired yet" for both instead of failing. Curated model lists per provider, free-form custom model ID, per-provider last-used model in workspaceState.
- `src/directApi.ts`: `sendDirectMessageStream` for chat-completions/Gemini/Anthropic/Azure; image parts (`DirectContentPart`, `image_url` data URLs) wired for chat-completions/Azure/Anthropic/Gemini — Copilot takes text only in this VS Code, so pasted images are held with a plain note there. Streaming posts `streamDelta`/`streamDone` to the panel; the panel shows a pending bubble and replaces it with the final reply.
- `src/onboarding.ts`: three first-run cards (Copilot primary, free Groq key, existing bot), `vscodeAtLeast` ≥1.90.0, graceful fallback to the old two-path setup panel when no card data arrives. Chats are tagged `direct:copilot:<mode>` so Copilot chats never mix with other modes.
- `src/statusStrip.ts`: model, mode, connection, usage/rate-limit state; `parseRetryAfter`, 60s fallback. The panel renders it as a strip under the header, with the air-gap flag when that profile is on.
- `src/sessions.ts`: multi-tab sessions (`listTabs`/`rename`/`close`/`switchTo`, max 20). The panel renders a tab bar; double-click renames.
- `src/feedbackLoop.ts`: at most two auto fix rounds per turn — Problems diagnostics for the files the turn changed, plus the tail of a failed command, fed back; the same error is never fed back twice. The host resets the loop per user turn and clears the last terminal output per turn.
- `src/planDocs.ts`: editable plan documents with step tracking (`parsePlanSteps`, `createPlanDoc`/`markStepDone`/`setActiveStep`/`advancePlan`). Plan mode saves the plan; Build turns advance the active step when files change; the panel renders a checklist.
- `src/context.ts`: `@terminal`, `@git-changes`, `@url:`, `@folder/`, `@symbol:` resolvers alongside `@path`; `totalChars` uses `directTextContent` so image parts do not inflate the count. `src/tokenMeter.ts`: chars/4 estimate, usage meter, `/compact` (keeps the system prompt and the last 4 turns; in Bot API mode the server keeps its own thread history, so compaction there is local only).
- `src/rules.ts`: `.sanremes/rules`, `AGENTS.md`, `.claude/skills/*/SKILL.md` with frontmatter; precedence workspace rules > AGENTS.md > skills. The host reloads the block on save and on workspace-folder change.
- `src/imagePaste.ts`: PNG/JPEG/WebP/GIF, 5 MB cap, max 4 per turn. Vision is model-gated, not provider-binary: Groq needs a vision model (the configured gpt-oss is not one), DeepSeek vision needs `deepseek-flash` only, Mistral Large 4 IS multimodal, Grok 4 IS multimodal.
- `src/botApi.ts`: MCP methods (`listMcpServers`, `listBotMcpServers`, `getMcpServer`, `setMcpServerEnabled`) and `listAdminActivity`, all over the Bot API door — they surface `needs_newer_server` until the server adds the replay. The replays landed in this version in `server/routes/bot-api-extended.ts` (MCP list/per-bot/PATCH + activity), so a desktop at v0.1.14 or newer lights them up; older desktops show the same "Needs a newer desktop server" state.
- `src/templates.ts`: Debug/Test/Docs/Data/Review templates (name, blurb, system-prompt addition, work mode, preset match by word prefix — "docs" does not match "Doctor"). Templates are not server features; the panel arms one and its instructions ride the next turn's system prompt.
- `src/autocomplete.ts`: opt-in inline autocomplete (`InlineCompletionEngine`, debounce, prefix cache, abort on typing) over a Direct provider's small model. Off by default; Copilot has its own completion in VS Code already.
- `src/sharedMemory.ts`: hand-offs between bots (`HandoffStore`, globalState; the server has no shared hand-off route, so hand-offs travel as pasteable text via the Hub). `src/auditLog.ts`: append-only log of auto-applied edits, shell runs and checkpoint restores, plus the server audit rows. `src/airgap.ts`: local-only profile (Ollama/LM Studio only, localhost validation, clear flag). `src/codeIndex.ts`: fast file/symbol index (regex extraction, 5,000-file/512 KB caps); embeddings are a recorded gap — no embedding model or vector store with zero new deps and no network. `src/dataEngineer.ts`: SQL prompt pack (generate/explain/dry-run, five checks, "no live DB connection"), dbt schema.yml parsing, Jupyter `notebook.cell.execute` action with honest no-Jupyter guidance, dbt model + Airflow DAG scaffolding.
- `src/walkthrough.ts`: 7 steps, `WALKTHROUGH_ID = "sanremes.getStarted"`; the walkthrough has no media images, so no media keys are declared.
- Bot API mode streaming is progress events only (server/bot-api-host.ts): POST `{stream: true}` returns SSE `started` → `working` (every 2s) → terminal `reply`/`needs_approval`/`still_working`/`error`; GET `?thread=&stream=1` follows an open thread (up to 5 min). `BotApiStreamEvent` is mirrored in `shared/bot-api.ts`. Token streaming is a gap with an exact reason: the engine answers whole via `startTurn`'s single `onSettled` callback; no token callback exists in the host; adding one needs engine changes in `server/index.ts` — no token deltas are faked.
- The Hub is fifteen tabs (the twelve from v0.4.0 plus MCP, Hand-offs, Audit). `hub.test.ts` pins the count at 15.
- `npm test`: 266 tests. `scripts/verify-live.mts` covers Bot API flows only and is unaffected — it does not import `extension.ts`.

## What version 6 adds: development bots, standalone

- `src/devBots.ts` + `src/devBotsEngineering*.ts`: the 66 engineering templates from the desktop gallery, bundled as data — no desktop app and no Bot API call for this feature. The data files are generated by `scripts/extract-dev-bots.mts` from `src/lib/agency-bots/engineering*.ts` (run it to refresh; do not hand-edit). Souls are copied verbatim. MIT attribution in each generated file's header, pointing at `third_party/agency-agents/LICENSE`, in the same style as `src/templates.ts`.
- `src/devBots.ts`: `DEV_BOTS`, `devBotById`, `searchDevBots` (name/title/description, case-insensitive, empty query lists all 66).
- Picking: `SanRemes: Chat with a Development Bot` (`sanremes.useDevBot`) opens a QuickPick; `SanRemes: Use a Specialized Bot Template` has a "Development bots…" entry that opens the same picker; the Hub gains a sixteenth tab, Dev bots, with search and a Chat button per bot. A picked bot arms its soul as the session's template addition — the same slot the five built-in templates use — so in Direct mode it is appended to the system message and in Bot API mode it rides the first message, with a plain-words note that the desktop bot answers with its own soul too. Picking a built-in template clears an armed dev bot; starting a new chat clears both.
- The Hub Dev bots tab loads locally (`loadSection` special-cases it before the Bot API config check), so it works with no key, no bot ID and no desktop running. There is no offline or old-desktop state for it — it cannot be offline.
- `npm test`: 273 tests. `scripts/verify-live.mts`: 5 new dev-bot checks (66 count, Data Engineer name, search, soul in the Direct system message with no Bot API call).

## Verification

- `npm test`: the client against a fake HTTP server plus the pure modules
  against temp dirs (117 tests, including a DOM-free load test that requires
  the compiled documents modules in a plain Node child process — the guard
  against another activation crash like the 0.3.0 pdfjs-dist one).
- `scripts/verify-live.mts`: the compiled client against a real isolated
  fixture server with a fake engine (`launchVerificationServer`), mirroring
  `server/bot-api.e2e.test.ts`, plus the composed-message shape over the
  wire, snapshot/diff/restore on real files, the permission-mode line in
  the composed message, permission gating decisions, video keyframe times,
  and document round-trips on real files on disk. Never verify against the
  live app or data.
- VS Code itself cannot be launched on this Linux VM, so the panel UI is
  verified by packaging + tests, not by clicking through it. Say so in
  release notes; do not claim a live UI test. The end-to-end "bot edits a
  file" flow cannot run here either: the fixture's fake engine never edits
  files. End-to-end video understanding cannot be verified here either.

## Rules

- Every webview view contribution in package.json MUST declare
  `"type": "webview"`. Without it VS Code treats the view as a tree view,
  never calls `resolveWebviewView`, and shows "no data provider registered"
  with no error anywhere — activation succeeds and commands register, so
  the failure is silent. That was the 0.3.1 panel bug (fixed in 0.3.2);
  `src/manifest.test.ts` fails the build if the field goes missing again.
  The contributed view id must also match the id passed to
  `registerWebviewViewProvider` in `src/extension.ts` exactly, and
  `activationEvents` must contain `onView:<id>`.
- Repo house rules apply (`~/workspace/sanremes/AGENTS.md`): comments only
  for what the code cannot say; Lucide icons only, no emoji as icons.
- The key lives in SecretStorage only. Never log it, never write it to a
  file, never put it in a test. The per-bot key map is SecretStorage too.
- Never apply an edit or run a command without the user's click — unless
  the current permission mode allows it: Ask always requires the click;
  Always allow auto-applies edits inside the workspace (shell still asks);
  Full control auto-runs edits and shell, with the destructive-shell deny
  list still asking in every mode. Every auto action is logged in the
  panel and covered by the turn checkpoint, so it stays undoable.
