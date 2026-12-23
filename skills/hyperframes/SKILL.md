---
name: hyperframes
description: "Render a finished HTML motion composition to a deterministic MP4 with the HyperFrames CLI (Node 22+ and FFmpeg). Use when a composition is already authored and needs rendering, when the person asks for a deterministic HTML-to-video render, or when motion-graphics needs its render half. Authoring lives in motion-graphics; this skill is the render contract and the CLI loop only."
---

# HyperFrames

Render a finished HTML composition to a deterministic MP4 with the HyperFrames
CLI. Same project, same frames, every time.

Adapted from heygen-com/hyperframes (Apache-2.0). The upstream project ships
20 motion skills; SanRemes already covers the authoring half in
`motion-graphics` (kinetic type, charts, explainers, ads, lower thirds,
B-roll) and the rendering half in the provider `server/motion-hyperframes.ts`
plus the `system-local-video` prebuilt system. This skill is only the gap:
which render to pick for a brief, the deterministic contract, and the CLI loop.

## When to use this skill

- A composition is already authored (HTML + timing) and needs rendering to
  MP4. This is the render half; authoring lives in `motion-graphics`.
- The person asks for a deterministic HTML-to-video render, a title card, a
  kinetic-caption clip, an explainer, or a slideshow, rendered locally with
  no paid video key and no generated footage.
- The person asks for HyperFrames by name.

Do not use it for cutting existing footage (`video-shorts` or `ffmpeg`),
for a 3D scene (`threejs`), or for AI-generated footage — HyperFrames
animates authored HTML; it never films anything.

## The router

Pick the render kind from the brief before touching the CLI:

| Brief | Render kind | Authoring pack |
| --- | --- | --- |
| One line per scene, a title or a quote | Title cards | kinetic-typography |
| Timed spoken lines on screen | Kinetic captions | kinetic-typography |
| A titled walkthrough with steps | Explainer | explainer-video |
| Images with captions, in order | Slideshow | b-roll / explainer |

Reels are vertical 1080x1920 by default. Landscape 1280x720 is for explainers
meant for a wide screen. Keep each title card under 120 characters so it fits
the frame. Keep each caption line short enough to read aloud in one breath,
and time it to the words it carries. Captions go in the script's own language
and script: Tamil lines stay in Tamil script, never transliterated unless the
person asks.

## The deterministic contract

Read `references/contract.md`. The short version: the composition is a
self-contained project (HTML + CSS + timing), the render is a pure function
of that project (same project renders the same frames every time), and when a
render looks wrong you change the project, not the prompt, and re-render.

## The CLI loop

Read `references/cli-loop.md`. The short version: probe the prerequisites
(Node 22 or newer, the `hyperframes` CLI on PATH or `SANREMES_HYPERFRAMES_CLI`,
ffmpeg on PATH or `SANREMES_FFMPEG_PATH`), build the project, render, then
inspect the frames before calling it done. When a prerequisite is missing,
say which one in plain words and stop — never pretend a render happened.
When the CLI is missing, fall back to the local ffmpeg explainer and say so;
the local provider stays the default. HyperFrames is the pick when the brief
needs captions, slideshows, or vertical reels.

## Telemetry

Upstream HyperFrames has a telemetry command (`npx hyperframes events`). It is
opt-in only: never run it, and never enable any telemetry flag, without the
person's explicit say-so. A render must not phone home.

## Limits

- No generated footage and no AI voice here. A render is animation from
  authored HTML, not a filmed clip — never claim otherwise.
- A chart without sourced numbers is not built. Ask for the numbers or leave
  the chart out.
- Never send, publish or schedule a video without explicit approval. Return
  the finished file path and what kind of video it is.
