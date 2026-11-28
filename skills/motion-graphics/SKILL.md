---
name: motion-graphics
description: "Animated text, data graphics and Reels formats built in code: kinetic type, charts, explainers, lower thirds and B-roll graphics. Use when the person asks for motion graphics, animated text, an animated chart, or an animated explainer."
---

# Motion Graphics

Build motion graphics in code: text that moves, numbers that count, charts that draw
themselves, and short-form formats for Reels and TikTok. The picture is authored as HTML
and rendered to video, so every frame is editable text, not a locked render.

Source: a subset of Motion Skills (https://github.com/iart-ai/motion-skills), MIT license.
That project holds 56 skills in 19 packs; this skill covers the packs below, and the
wording here is SanRemes's own.

## Packs covered

| Pack | For |
| --- | --- |
| tiktok-video-skills | TikTok / Reels / Shorts formats (4 skills) |
| kinetic-typography-skills | Kinetic type and text animation |
| data-animation-skills | Animated charts and data stories (3 skills) |
| explainer-video-skills | Explainers and lessons (5 skills) |
| ad-video-skills | Brand ads and promos (3 skills) |
| lower-thirds-skills | Transparent lower thirds for streams and podcasts |
| b-roll-skills | B-roll motion graphics drawn from what is said |

Packs outside this list (web animation, maps, Manim maths, generative illustration, WebGL)
are out of scope: say so and point at the `video-catalog` skill when the person asks for
one of them.

## When to use this skill

- The person asks for animated text, a kinetic-type title, an animated chart, a data story,
  an explainer, or a lower third.
- The person wants a Reels or TikTok format built from a script rather than cut from
  footage.

Do not use it for cutting existing footage (`video-shorts` or `ffmpeg` skill), for a 3D
scene (`threejs` skill), or for rendering a finished composition — that is the HyperFrames
provider in `server/motion-hyperframes.ts` or the local ffmpeg provider in
`server/motion-local.ts`.

## How to build

1. **Ask for the words first.** A motion graphic is a script: the lines on screen, in
   order, with the emphasis. Never invent copy, numbers or claims.
2. **Pick the format.** One idea per scene, one scene per line of copy. A chart gets its
   numbers from the person or a named source, never from memory.
3. **Author the composition as HTML.** Text, timing and easing live in the markup and
   styles, so the person can ask for a word changed without a re-render of everything.
4. **Keep it readable.** Large type, high contrast, no more than a few words on screen at
   once. Motion explains a change; it never decorates.
5. **Render and verify.** Render the composition to mp4, then watch the frames: every line
   of copy readable, nothing clipped at the edges, the picture moving through the whole
   clip.

## Limits

- No generated footage and no AI voice here: motion graphics are authored, not filmed.
- A chart without sourced numbers is not built. Ask for the numbers or leave the chart out.
- Vertical formats are 1080x1920 at 30 fps; horizontal explainers are 1920x1080 at 30 fps.
  Other sizes need a reason.
