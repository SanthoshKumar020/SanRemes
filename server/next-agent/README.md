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
  Honest limits: frame pixel transport, native overlay window, UIA/DOM/
  accessibility executors and the model itself plug in behind these
  contracts — this layer validates, gates and verifies; it does not see
  or click by itself, and claims no Skydive/GPT-level intelligence.
