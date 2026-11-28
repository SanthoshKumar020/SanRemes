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
   a hard dependency.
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
