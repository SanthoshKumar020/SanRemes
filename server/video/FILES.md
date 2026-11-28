# Video stack files

Every file created by this piece. No existing file was edited.

## Server

- `server/video/yt-dlp.ts` — video URL ingest: validation, yt-dlp availability check, download command, failure explanations, download runner.
- `server/video/yt-dlp.test.ts` — tests for the above.
- `server/video/ffmpeg-ops.ts` — ffmpeg command builders as pure functions: cut, trim, reframe to vertical 1080x1920, loudness normalize, burn-in captions, per-platform export presets.
- `server/video/ffmpeg-ops.test.ts` — tests for the above.
- `server/motion-hyperframes.ts` — optional HyperFrames `MotionProvider`: Node 22+ and CLI availability checks, HTML composition builder, render via the CLI.
- `server/motion-hyperframes.test.ts` — tests for the above.
- `server/video/WIRING.md` — release wiring steps (this file's sibling).
- `server/video/FILES.md` — this list.

## Skills

- `skills/video-shorts/SKILL.md` — long video to vertical Shorts (Claude Shorts, MIT).
- `skills/video-shorts/manifest.json`
- `skills/video-shorts/video-shorts.test.ts`
- `skills/ffmpeg/SKILL.md` — local ffmpeg operations (FFmpeg Skill, MIT).
- `skills/ffmpeg/manifest.json`
- `skills/ffmpeg/ffmpeg.test.ts`
- `skills/motion-graphics/SKILL.md` — animated text, data graphics, Reels formats (Motion Skills, MIT).
- `skills/motion-graphics/manifest.json`
- `skills/motion-graphics/motion-graphics.test.ts`
- `skills/threejs/SKILL.md` — 3D scenes, intros, backgrounds, logos (Three.js Skills, MIT).
- `skills/threejs/manifest.json`
- `skills/threejs/threejs.test.ts`
- `skills/ghost-editor/SKILL.md` — talking-head take to finished reel, 19 styles (Ghost Editor, MIT).
- `skills/ghost-editor/manifest.json`
- `skills/ghost-editor/ghost-editor.test.ts`
- `skills/reel-style/SKILL.md` — edit in the style of a reference reel (original SanRemes wording; upstream Video Editor Agent declares no license, so no text was reused).
- `skills/reel-style/manifest.json`
- `skills/reel-style/reel-style.test.ts`
- `skills/video-catalog/SKILL.md` — how to use the catalog (reference list, not a runtime feature).
- `skills/video-catalog/manifest.json`
- `skills/video-catalog/catalog.md` — curated video repos with URLs and license status (upstream Awesome Claude Video Skills list, license undeclared).
- `skills/video-catalog/video-catalog.test.ts`
