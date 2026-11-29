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
  only on a click, in a visible terminal named SanRemes, via a temp script
  file whose output is captured to a temp log file; both are deleted after.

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
