# Video stack files

Every file created by this piece. No existing file was edited.

## Server

- `server/video/yt-dlp.ts` — video URL ingest: validation, yt-dlp availability check, download command, failure explanations, download runner.
- `server/video/yt-dlp.test.ts` — tests for the above.
- `server/video/ffmpeg-ops.ts` — ffmpeg command builders as pure functions: cut, trim, reframe to vertical 1080x1920, loudness normalize, burn-in captions, per-platform export presets.
- `server/video/ffmpeg-ops.test.ts` — tests for the above.
- `server/video/timeline.ts` — timeline / edit-decision model: Project/Timeline/Track/Clip/Transition types, validation (overlaps, gaps, ordering, transition edges and dissolve handles) and a compiler to ffmpeg `filter_complex` / `concat` / `xfade` argv on the `motion-local.ts` assembly path.
- `server/video/timeline.test.ts` — tests for the above, including a golden ffmpeg command for a two-clip cut.
- `server/video/consistency.ts` — ArtCraft consistency patterns as pure prompt/plan builders: character identity and location-lock blocks, pose-continuity clip prompts, kitbash-style shot planner, frame-15 audit checklist and frame extraction. No model call, no dependency.
- `server/video/consistency.test.ts` — tests for the above.
- `server/video/keyframes.ts` — EffectCraft motion patterns as pure functions: keyframe tracks with easings and interpolation, ffmpeg expression/filter compilers (opacity, scale, zoompan, rotate, overlay position, fades) and a named transition library (cut, fade, crossfade, dissolve, slides, wipes, xfade).
- `server/video/keyframes.test.ts` — tests for the above.
- `server/motion-hyperframes.ts` — optional HyperFrames `MotionProvider`: Node 22+ and CLI availability checks, HTML composition builder, render via the CLI.
- `server/motion-hyperframes.test.ts` — tests for the above.
- `server/video/ffmpeg-path.ts` — the one ffmpeg resolution shared by Motion's local provider and the HyperFrames path: `SANREMES_FFMPEG_PATH` first, then ffmpeg on PATH. FFmpeg is not bundled.
- `server/video/ffmpeg-path.test.ts` — tests for the above, including the env-to-PATH fallback.
- `server/video/hyperframes-project.ts` — HyperFrames render jobs: a video brief (title cards, kinetic captions, explainer, slideshow; landscape or vertical 1080x1920) becomes a project directory plus render args. Pure construction, no CLI or ffmpeg run.
- `server/video/hyperframes-project.test.ts` — tests for the above.
- `server/systems/prebuilt.ts` — the Local Video System (`system-local-video`): the HyperFrames brief rules, seeded like every prebuilt System.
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
