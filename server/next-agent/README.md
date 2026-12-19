# Next-level agent core

Deterministic core from the 19 Dec 2026 research
(`~/workspace/research_notes/sanremes-next-level-agent-20261219-0452/report.md`):
API/code first → accessibility/DOM → vision GUI last, wrapped in a planner
with checkpoints, permission tiers, a skill library and a verifier.
This is not AGI and does not claim Skydive/GPT-level intelligence; it is the
reliable loop those systems use, with the model kept outside the safety gate.

Wired in without growing `server/index.ts` (at its line cap): the route
module `server/routes/next-agent.ts` is listed in `server/routes/table.ts`
(admin scope by default), backed by `service.ts` here (persistent plan
checkpoints, skill library and audit log under `<dataDir>/next-agent`,
real FFmpeg render + measured QA + bounded fix loop). CLI: `pnpm next-agent
status|plan "<goal>"|proposals <cap...>|render timeline.json|skills|audit|kill|resume`.

Modules:

- `planner.ts` — Plan-and-Execute DAG, dependency order, bounded retries,
  checkpoint serialize/resume (crash requeues a running step), video-edit plan.
- `permissions.ts` — tiers 0 auto / 1 notify / 2 ask / 3 human-only
  (payment, OTP, password, biometric, permanent delete, CAPTCHA).
- `skills.ts` — versioned skill library, success-rate tracking, search.
- `tool-acquisition.ts` — capability gaps → install *proposals*
  (winget/brew/apt/pip/npm; Play Store = open listing, user taps Install).
  Never executes an install.
- `learn-youtube.ts` — transcript (VTT/SRT/text) → draft skill with
  provenance; instruction-like lines in the transcript are dropped.
  Draft skills must pass a sandbox sample run before being trusted.
  Download tutorials only where rights allow; default is watch + notes.
- `video-pipeline.ts` — timeline JSON validation, FFmpeg argv compilation
  (trim/scale/concat/captions/music duck/loudnorm), QA issue detection.
- `verifier.ts` — bounded Reflexion loop grounded in external checks.
- `audit.ts` — hash-chained audit log + kill switch every executor checks.

Tests: `pnpm vitest run server/next-agent/next-agent.test.ts`
- `openreel.ts` — multi-track edit project model: transitions, effects,
  keyframes, text animations, karaoke ASS, beat markers, audio ducking,
  colour/LUT and export presets, undo/redo + autosave, project
  import/export (including legacy timelines), MCP-style edit actions, and
  flattening to the render timeline. Routes: `GET /edit/project|export`,
  `POST /edit/actions|mcp|undo|redo|import|render` under `/api/next-agent`.
  Feature concepts inspired by OpenReel Video by Augani
  (https://github.com/Augani/openreel-video), MIT License; original
  SanRemes implementation, no OpenReel source copied.
- `skydive.ts` — Skydive-style computer-use supervisor (original code, no
  model claimed): live screen-stream abstraction (frame ring buffer,
  fingerprint/settle/change detection, redaction zones, fps throttle),
  voice/text intake with partial-transcript early start (reversible prep
  only; send/delete/order/pay/call held for final + confirmation),
  overlay annotation model + SVG (circle/box/arrow/label/cursor, target
  highlight), session state machine (barge-in interrupt, mid-task steer,
  mouse/touch takeover, loop detection, step budget, latency stats),
  pause-before-send/delete confirm checkpoints (one-time, payload-bound,
  expiring; payment human-only), Pilot adapters across Windows UIA /
  browser DOM / Android accessibility / phone mirror (tree/DOM grounding
  first, vision Set-of-Mark second, coordinates last), phone-mirroring
  session model (user-approved pairing), and gated worked flows:
  DaVinci/OpenReel/FFmpeg video edit, WhatsApp + Zepto via mirror, music,
  snake game, Paint. Routes under `/api/next-agent/skydive/`:
  `session|command|frame|control|confirm|pilot/validate|mirror|overlay`.
  Honest limits: the model itself plugs in behind these contracts — this
  layer validates, gates and verifies; it claims no Skydive/GPT-level
  intelligence. Real executors behind it are below.

## Executors (real, 19 Dec 2026)

- `browser-executor.ts` — Playwright Chromium DOM executor: fresh context
  (no saved logins), navigate (https / localhost-http only), DOM +
  accessibility snapshot, click/type by role/label/placeholder/text
  (ambiguous matches refused, never guessed), scroll/key, screenshot PNG
  frames pushed into the skydive stream, verify-after-action (field value,
  fingerprint/text change). Send/delete/order/publish pause on the
  payload-bound ConfirmGate; payment/OTP/password/CAPTCHA are human-only
  (CAPTCHA on page = stop). Kill switch checked before launch and every
  action. Playwright is currently a devDependency: in a packaged build
  without it the executor reports unavailable instead of faking success.
  CLI: `pnpm next-agent browser <url> [actions-json] [overlay-png]`.
  Routes: `POST /api/next-agent/executor/browser[/close]`.
- `edit-video.ts` — clip path + plain instruction → OpenReel project →
  FFmpeg render + measured QA + bounded fix → MP4. Deterministic keyword
  parsing (vertical/720p/karaoke/caption "..."/crossfade/ducking/colour/
  speed/trim); unknown words are reported as ignored, not invented.
  Audio-less clips render with generated silence; music loops.
  CLI: `pnpm next-agent edit-video <clip> "<instruction>" [out.mp4] [music]`
  and `pnpm next-agent demo-edit [out.mp4]` (synthetic proof render).
  Route: `POST /api/next-agent/executor/edit-video`.
- `remote-executor.ts` — SanRemes-side adapters to the MACHI agents that
  own desktop/phone execution: Windows UIA agent
  (`phone-agent/windows-agent`, :8765, pairing token + scopes + replay
  nonce/timestamp; `/ui/click|type|scroll`, `/screen`) and Android via the
  backend task queue (`phone-agent/backend`, :8766; queued is reported as
  queued, never done — poll `executor/remote/task`). Not paired /
  unreachable are reported plainly; dangerous actions pass the same
  ConfirmGate first. Config via `SANREMES_WINDOWS_AGENT_URL/TOKEN`,
  `SANREMES_MACHI_BACKEND_URL/ADMIN_TOKEN`, `SANREMES_ANDROID_DEVICE_ID`.
  CLI: `pnpm next-agent remote-health`.
  Routes: `POST /api/next-agent/executor/remote/health|dispatch|screen|task`.
- `overlay-render.ts` — composites overlay annotations onto a real
  screenshot frame (FFmpeg drawbox/drawtext; this FFmpeg does not
  rasterize SVG) as watchable proof. Route:
  `POST /api/next-agent/executor/overlay`. The native always-on-top
  overlay window is still Electron-shell work and is not claimed.

Still not real: a model deciding actions by itself, native overlay
window, desktop pixel capture/streaming from the user's PC screen (the
Windows agent returns the UIA tree, not video), phone screen mirroring
pixels, and any logged-in-site automation. WhatsApp/Zepto still run
through the paired phone agent + confirm gate, payment stays human.
