# ArtCraft (storytold/artcraft) — attribution

Source: https://github.com/storytold/artcraft — dual-licensed MIT OR
Apache-2.0 at the user's option (README: "ArtCraft is dual-licensed under
MIT or Apache-2.0, at your option"; both `LICENSE-MIT` and `LICENSE-APACHE`
ship in the repo). GitHub's API reports the license as Apache-2.0, which is
the one of the two it picks for display. SanRemes relies on the MIT option
for the attribution below; no ArtCraft code, asset, or model is copied into
this repo, so no license text is reproduced here.

Copyright (c) 2026 ArtCraft Team and the ArtCraft contributors (upstream LICENSE-MIT and NOTICE, verified 2026-11-29).

Studied at commit `17ae36b` (2026-11-28), cloned read-only to
`~/workspace/artcraft-check` (never run, built, or installed). 42,643 stars,
verified against the GitHub API 2026-11-29.

ArtCraft is "the IDE for artists": interactive AI image and video creation
— compose in 2D, stage scenes in 3D, choose the model. Its consistency
features (Image to Location, Character Identity Transfer, Character Posing,
Scene Blocking with Kitbashing, 3D Image Compositing, Background Removal)
directly attack SanRemes's #1 video pain: clip-to-clip character and
location consistency in the Zero Signal series pipeline. The full
feature-by-feature mapping is in
`docs/video/artcraft-consistency-patterns.md`.

## What was ported (patterns only, original code)

`server/video/consistency.ts` (+ `server/video/consistency.test.ts`) — pure
prompt/plan builders, no new dependency, no network, no paid key:

- Location lock and character identity blocks pasted verbatim into every
  clip prompt (ArtCraft's Image to Location + identity kit, in text form).
- Identity/pose split: the kit (face, hair, wardrobe, prop) never changes
  while the pose changes per shot (ArtCraft's Character Identity Transfer).
- Pose-continuity sentences from the previous shot's end pose, and a
  warning when a character first appears mid-scene (ArtCraft's Character
  Posing).
- Kitbash-style shot planner: camera angle, placement, and depth per shot,
  with warnings for >10s clips and over-long dialogue lines (ArtCraft's
  Scene Blocking with Kitbashing).
- Reference roles: one numbered job per reference image, max 7 (ArtCraft's
  prompt-box `RefImage` discipline).
- Frame-15 audit checklist and an ffmpeg frame-extraction builder
  (ArtCraft's snapshot-then-audit flow, via the local pipeline).

The builders feed the existing local pipeline only: prompts fit
`server/image/image.ts` `ImageOptions` (2000-char cap, asserted by test),
and the frame builder feeds the machine's ffmpeg like
`server/video/ffmpeg-ops.ts`.

## What was deliberately NOT included

- **No ArtCraft code.** The 3D scene editor (`pagescene`, Three.js-based),
  pose-mode rigging, snapshot flow, and prompt-box UI were studied, not
  copied. A 3D stage in SanRemes would be a product decision, not a port.
- **No model catalog integration.** ArtCraft's 62 models (Seedance, Kling,
  Veo, Sora, Nano Banana, GPT Image, FLUX, Suno, Hunyuan 3D, Marble, plus
  Grok, Midjourney, World Labs) are all paid provider models. Under the
  free-only rule none is integrated, keyed, or called. The catalog is
  recorded for reference in the design doc only.
- **No background removal.** ArtCraft's endpoint is backed by fal-ai's
  rembg (paid). SanRemes has no local removal backend; the free path would
  be a local rembg sidecar, which is undecided and not wired here.
- **No canvas masks / inpainting, no prompted editing.** Paid-provider
  features (Nano Banana Pro, GPT Image); no local equivalent exists in
  `server/image/`.
- **No voice work.** ArtCraft has no voice-locking feature; the Zero Signal
  pipeline's voice rules stand unchanged.
