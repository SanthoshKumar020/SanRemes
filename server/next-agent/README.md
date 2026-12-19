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

## Using it from normal chat (installed app)

No separate screen: type a trigger phrase in any ordinary SanRemes chat
(`server/next-agent/chat-intercept.ts`, claimed in
`server/routes/bot-messages.ts` before a model turn starts). The reply
appears in that chat as a bot message; a render's result follows as
another message when it finishes. Admin scope only — the same scope
`/api/next-agent/*` requires — and only while that thread is idle; a
busy thread, a room, a reply, a widget press or a non-admin sender all
pass through to normal chat unchanged, as does every non-trigger line.

Exact triggers (case-insensitive, start of the message):

- `edit this video …`, `edit the clip …`, `cut my reel …`, bare
  `edit video` — creates a checkpointed video-edit plan. Add a clip
  path (`edit this video C:\clips\reel.mp4 vertical captions "hi"`)
  and it actually renders in the background and posts the output path
  + QA result in chat. No path = plan only, reply asks for the path.
- `machi edit|cut|trim|send|order|delete|pay|install …`, and
  `machi <…video/reel/clip… edit/cut/trim…>` (e.g. `machi indha video
  edit pannu`). Casual lines like `machi ena pandra?` or `machi, how
  do I edit this video?` are NOT triggers.
- `machi executor status|stop|resume` — HUD-style status, kill switch
  on/off for the executor layer (normal chat unaffected).
- `/machi <anything>`, `next-agent: <anything>`, `skydive: <anything>`
  — explicit command; anything not matching a gated/edit/status intent
  becomes a generic gated plan.

Gates from chat are the executor gates, never weaker: `pay …`, or any
line naming OTP/password/CAPTCHA/biometric, is human-only — held,
nothing executed, nothing stored with the secret. `send/order/delete/
publish/upload/install/call …` is held for your confirmation and
nothing executes; installs are only ever proposals, never run. There
is no in-chat confirm button yet, so a held action is done by you in
the app it belongs to (or via the `/api/next-agent/skydive/confirm`
API), not approved from chat.

Honest limits of the chat path: the plan/render/status layer is real,
but a chat line does not drive the browser/phone/desktop executors by
itself — those still need their routes/paired agents. FFmpeg is not
bundled in the packaged app (no ffmpeg in `electron-builder.yml`
extraResources; `edit-video.ts` calls `ffmpeg`/`ffprobe` from PATH),
so rendering works only where FFmpeg is installed; chat warns when it
is missing. Playwright is a devDependency (`@playwright/test`) and is
not in the packaged build, so the browser executor reports unavailable
there instead of faking success.

## Speed layer (`speed.ts`)

Latency lives in model round trips, executor steps, process spawns and
sequential I/O — not parsing. The speed layer attacks round trips: expanded
instant local path (open/search/scroll/back/time/play answered with no
model call; dangerous verbs still only return a gate), partial-transcript
stabilizer + speculative prep for reversible intents only, parallel/DAG
batch tool execution, hedged free-model calls, TTL cache + singleflight,
fastest-measured-free routing (`recordModelLatency` feeds EWMA), coalesced
persistence writes, cached tool-presence status, and parallel FFmpeg QA
passes. `GET /api/next-agent/speed` shows measured latency + routing.
Bench: `pnpm bench:next-agent-speed` (same machine, before/after).
Measured 19 Dec 2026 on the dev VM (p50): status 62.6ms -> 0.002ms,
plan creation 0.225ms -> 0.008ms, frame push (200 labels) 0.077ms ->
0.034ms, QA on a 3s clip 335ms -> ~296ms (CPU-bound here). Model latency
itself is the provider's; this layer only avoids or overlaps calls.

## Jarvis layer (`jarvis.ts` + phone PWA)

Skydive-shaped live voice agent (research:
`~/workspace/research_notes/jarvis-skydive-20261219-0748/report.md`):
**laptop = brain + hands, phone = ears/mouth/eyes/remote**, one shared
session/transcript, whichever device spoke last gets the spoken reply.
Deterministic tools first (API/MCP/CLI → accessibility tree/DOM → vision
Set-of-Mark → coordinates last); the instant local path answers before any
model route. Partials only prepare reversible steps; barge-in cancels speech
and "stop/vendam" interrupts the task; steer/takeover/resume via control.
Live screen is event-driven frame intake (app/title/labels + fingerprint,
settle detection) with overlay annotations (SVG) — pixels stay in the
adapter. Existing approvals are unchanged: confirm checkpoints are the same
payload-bound, expiring gate, payment/OTP/password stay human-only.

Voice pipeline is a cascade (wake → VAD → STT → router → TTS) with honest
hook status in `GET /api/next-agent/jarvis/status`: the phone PWA
(`public/jarvis/`, installable, push-to-talk, stop + confirm buttons, live
screen status) uses browser Web Speech today; Moonshine/faster-whisper,
Silero VAD, Kokoro, openWakeWord/sherpa-onnx and Pipecat SmallWebRTC plug in
behind `registerVoiceHook()` when installed — none are bundled or faked.
Routes: `GET jarvis/status|screen`, `POST jarvis/devices|voice|control|
confirm|screen/frame|overlay|speech-done` under `/api/next-agent`.
Phone reaches the laptop over same Wi-Fi or a private mesh
(Tailscale/WireGuard) with the existing admin auth — never port-forward.
- `skyvern.ts` — AI page commands + reusable browser workflows (original
  code; concepts inspired by Skyvern, AGPL-3.0, no source copied):
  `classifyTask` picks the cheapest sufficient command, `AiPage.act`
  is selector-first then deterministic prompt parsing then a pluggable
  model hook (`registerSkyvernModel`, none bundled/faked),
  `extract` (schema fields from the page snapshot), `validate`
  (yes/no with evidence), `prompt`, `fillForm` (label-matched, sensitive
  fields never filled, submit explicit + confirm-gated), `downloadFile`
  (https/localhost only, size cap, sha256), and `SkyvernManager`
  workflows (navigate/act/extract/validate/form/download/for-each/
  condition blocks, run history, livestream events + pollable status).
  Existing gates unchanged. Routes: `GET skyvern/status|workflows`,
  `POST skyvern/classify|act|extract|validate|prompt|form|download|
  workflows|workflow/run` under `/api/next-agent`.
