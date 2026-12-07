# Video stack wiring

Exact steps for the release. Nothing here is wired yet: this piece only adds the
files. The release agent makes the edits below, in the existing files named.

## 1. yt-dlp ingest into the turn-video flow

File: `server/video/yt-dlp.ts`. Existing flow: `server/turn-video.ts`.

1. In the turn-video flow, when the person gives a video link instead of an
   attached file, call `validateVideoUrl(link)`. Refuse with its reason when it
   is not ok.
2. Call `downloadVideoUrl(url, outDir)` with an `outDir` inside the bot's
   working folder (never a shared or system directory). It checks yt-dlp is
   installed, downloads the best-quality mp4, and returns the file path.
3. Pass the returned file into the existing frame sampling as a
   `TurnVideoInput` with mime `video/mp4`, so the model sees the downloaded
   video exactly like an attached one.
4. Surface `YT_DLP_PERMISSION_NOTE` with the result: only the person's own
   content or content they have permission to use.
5. Do not add a yt-dlp dependency to `package.json`. yt-dlp stays an optional
   tool on the machine; when it is missing, `downloadVideoUrl` refuses in
   plain words and the flow continues without the download.

## 2. HyperFrames provider registration in the Motion provider selection

Files: `server/motion-hyperframes.ts`, `server/motion.ts`, `server/motion-local.ts`.

1. Import `createHyperframesMotionProvider` from
   `./motion-hyperframes.ts` wherever the Motion provider is chosen. Do not
   edit `server/motion.ts` or `server/motion-local.ts`.
2. Register it as an optional provider with id `hyperframes`, behind the local
   provider: the local ffmpeg provider (`local`) stays the default, and
   HyperFrames is attempted only when the person or the admin picks it.
3. Gate the attempt on `hyperframesStatus()`: Node 22 or newer and the
   `hyperframes` CLI on PATH. When it is not available, report its reason in
   plain words and fall back to the local provider — never fail the turn.
4. Pass an `outDir` inside the bot's working folder. `generate(prompt)` writes
   a temporary HTML composition from the prompt's sentences, renders it with
   `hyperframes render <projectDir> -o <outFile>`, and returns the mp4 path.
5. Do not add HyperFrames to `package.json` and do not install it. It is never
   a hard dependency. The CLI resolves from `SANREMES_HYPERFRAMES_CLI`, a
   bundled binary beside the packaged app when one is staged there, or
   `hyperframes` on PATH (`resolveHyperframesCli`); ffmpeg resolves the same
   way Motion's local provider finds it (`server/video/ffmpeg-path.ts`) and
   is not bundled either. The provider refuses in plain words when either is
   missing, and the Local Video System (`system-local-video`) carries the
   brief rules for the four render kinds.
6. Verify against the installed CLI before release: run
   `hyperframes render` on a project directory written by `compositionHtml`
   and confirm the mp4 plays. The composition is a plain animated HTML page;
   if the installed CLI wants a project manifest or different flags, adjust
   `buildRenderArgs` in the provider, not the call sites.

## 3. Skill discovery via the skills library

Files: `skills/video-shorts/`, `skills/ffmpeg/`, `skills/motion-graphics/`,
`skills/threejs/`, `skills/ghost-editor/`, `skills/reel-style/`,
`skills/video-catalog/`.

1. No code change is needed: `loadBundledSkills` in
   `server/skill-library.ts` reads every directory under `skills/` that holds
   a `manifest.json` and a `SKILL.md`. The seven new skills are picked up
   automatically once their folders land.
2. Confirm discovery after the release lands by running the seven skill tests
   (see `server/video/FILES.md`) and checking each skill appears in the
   library listing.
3. The `ffmpeg` skill's operations map to the builders in
   `server/video/ffmpeg-ops.ts`; the `video-shorts` skill's export step maps
   to the same file's presets. No new tool registration is needed for either.
4. `skills/video-catalog/catalog.md` is a reference list only. It is read by
   the `video-catalog` skill and is never executed, installed or fetched from.

## 4. Consistency builders into the series clip flow

Files: `server/video/consistency.ts`. Design doc:
`docs/video/artcraft-consistency-patterns.md`. No registration is needed:
the module is pure functions, like `ffmpeg-ops.ts`.

1. Call `planSceneShots(locationLock, beats)` once per scene. It assigns a
   camera angle, placement, and depth per shot and returns warnings for
   clips over 10s, dialogue lines over ~25 words per 10s, and characters
   first appearing mid-scene.
2. Per shot, call `buildClipPrompt({ kits, location, style, shot,
   previousEndPose: previousShot?.endPose })`. The returned `prompt` and
   `negativePrompt` fit `ImageOptions` (2000-char cap, asserted by test):
   pass them to the local image pipeline to generate the canon keyframe,
   audit the keyframe, then animate from it.
3. After each clip renders, call `extractAuditFrameArgs(clipPath, framePath)`
   and run it against the machine's ffmpeg to pull frame 15; check it
   against `continuityChecklist(kits, location, shots.length)`.
4. Do not add any paid provider or key for this: every ArtCraft model in the
   design doc's catalog is paid, and the module deliberately wires none of
   them.

## 5. Timeline compiler into the Motion assembly path

Files: `server/video/timeline.ts`. Design doc:
`docs/video/filmcraft-nle-mapping.md`. No registration is needed: the
module is pure functions, like `ffmpeg-ops.ts`.

1. Build a `Timeline` (one flattened video track; multi-track video is a
   validation error) and call `validateTimeline(timeline)` before compiling.
   It rejects overlapping clips and bad transition edges, and warns on gaps.
2. Call `compileTimeline(timeline)` to get ffmpeg argv on the exact
   assembly path `server/motion-local.ts` already uses (inputs, one
   `-filter_complex`, `-map`, libx264/yuv420p, aac, `+faststart`). Cuts go
   through `concat`, gaps become black lavfi segments, dissolves become an
   `xfade` chain with NLE-style handles, and the render is clamped to the
   video duration with `-t` so a longer music bed cannot stretch the clip.
3. Audio dips through dissolves: the compiler does no constant-power audio
   crossfade. Say so if a dissolve sounds uneven; do not claim otherwise.

## 6. Keyframe and transition compilers into the Motion assembly path

Files: `server/video/keyframes.ts`. Design doc:
`docs/video/effectcraft-motion-patterns.md`. No registration is needed:
the module is pure functions, like `ffmpeg-ops.ts`.

1. Describe motion as a `KeyframeTrack` (property, time-ordered keys with
   time/value/easing) and sample it with `sampleTrack` /
   `sampleScalarTrack`. Named easings are linear, ease-in, ease-out,
   ease-in-out, and hold; arbitrary curves go through `{ cubicBezier }`.
2. Compile a scalar track to a guarded ffmpeg expression with
   `trackExpression`, or use the filter compilers directly:
   `opacityFilter`, `scaleFilter`, `zoompanFilter`, `rotateFilter`,
   `overlayPositionOptions`, `fadeInOutFilter`. Opacity goes through `geq`
   alpha with `T` (colorchannelmixer takes no time variable), and scale
   sets `eval=frame` (the default `eval=init` rejects frame variables).
3. Pick transitions from the `TRANSITIONS` library (cut, fade, crossfade,
   dissolve, slides, wipes) and render a dissolve between two inputs with
   `xfadeFilter`. The compilers were smoke-tested against real ffmpeg 8.1.2
   renders on this VM.
