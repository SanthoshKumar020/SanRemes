# HyperFrames

<https://github.com/heygen-com/hyperframes> — Apache License 2.0 —
Copyright 2026 HeyGen, Inc. — full text in `LICENSE`.

Open-source AI video editor: HTML, CSS and JavaScript compositions
rendered to deterministic MP4 locally (Node 22+ and FFmpeg), with 9
agent skills for captions, slideshows, motion graphics and Remotion
porting. Verified live 2026-11-30: repository page lists Apache
License 2.0.

SanRemes uses it as an optional local video path, never a hard
dependency: the HyperFrames CLI is resolved from
`SANREMES_HYPERFRAMES_CLI`, a bundled slot beside the packaged app, or
`hyperframes` on PATH (`server/motion-hyperframes.ts`), and the render
jobs are built by `server/video/hyperframes-project.ts`. No HyperFrames
code is vendored here; the project builder and the Local Video System
(`system-local-video` in `server/systems/prebuilt.ts`) are SanRemes's
own TypeScript. The CLI itself shells out to ffmpeg, which is also not
bundled: both local video paths share one resolution
(`server/video/ffmpeg-path.ts`) over the machine's ffmpeg.
