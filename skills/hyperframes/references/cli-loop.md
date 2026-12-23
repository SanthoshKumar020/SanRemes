# The CLI loop

Probe, build, render, inspect, fix the project, re-render.

## 1. Probe the prerequisites

Before rendering, check the machine can:

- **Node 22 or newer** (`node --version`). The HyperFrames CLI needs Node
  22+; an older Node means no HyperFrames render.
- **The `hyperframes` CLI on PATH**, or `SANREMES_HYPERFRAMES_CLI` pointing
  at it. Install with `npm install -g hyperframes` when it is missing.
- **ffmpeg on PATH**, or `SANREMES_FFMPEG_PATH` pointing at it.

When one is missing, say which in plain words and stop — never pretend a
render happened. When the CLI is missing, fall back to the local ffmpeg
explainer (`server/motion-local.ts`) and say so.

## 2. Build the project

Author the composition as HTML in a project folder (see
`references/contract.md`): one scene per line of copy, timing and easing in
the markup, local assets only. Get the words from the person first — a
motion graphic is a script, and its numbers come from the person or a named
source, never from memory.

## 3. Render

Run the CLI on the project folder. The render has a hard timeout (the
provider uses five minutes); a render that runs past it is a failed render,
not a slow one. The output is an MP4 at the project's declared size and
frame rate.

## 4. Inspect

Watch the frames before calling it done: every line of copy readable,
nothing clipped at the edges, the picture moving through the whole clip.
Check the frame count matches the expected duration.

## 5. Fix the project, re-render

When a render looks wrong, change the project — a word, a timing value, a
style — and re-render. Do not reword the brief and hope the next render
differs: the render is a pure function of the project, so only a project
change can change the frames.

## Telemetry

Upstream HyperFrames has a telemetry command (`npx hyperframes events`). It
is opt-in only: never run it, and never enable any telemetry flag, without
the person's explicit say-so.
