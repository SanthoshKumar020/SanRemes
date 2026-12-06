---
name: zero-signal-video-pipeline
description: "Produce a Zero Signal video episode as a locked-pipeline shoot with an identity kit, voice-first dialogue, LF2FF-chained 4–8s shots at 2.39:1 and 24fps, a frame-15 audit, and the specified loudness mix. Use when the user asks for a video episode, a shot, a reel, or a fix to a generated clip."
license: Apache-2.0
compatibility: Video generation tool with image input; ffmpeg; Python 3 (stdlib only)
cost-tier: low
---

# Zero Signal Video Pipeline

Produce a video episode as a locked-pipeline shoot. The pipeline is
designed to survive a small model: the model never invents continuity,
it copies the verbatim block and the previous frame. Every stage has
an exit gate; a failed audit re-renders, it never rewrites the prompt.

## When to use it, and when not to

Use it when the user asks for a video episode, a shot, a reel, or a fix
to a generated clip. Do not use it for a still image, a poster, or a
script with no video — those are not pipeline shoots.

## 1. Identity kit check

Before any generation, confirm the identity kit exists for every
character: 5–7 reference images (front, smile, 3/4 left and right,
profile, back, signature prop), 1080p+, even lighting, clean
backgrounds — plus location, wardrobe, and prop plates (see
`references/identity-kit.md`). No kit, no shoot: register the kit in
the video tool's identity feature first and use it on every clip.

## 2. Voice first: all dialogue before animating

Write and generate all dialogue before any clip is animated. Measure
each line's real read time and make each clip exactly as long as its
line — a line never crosses a cut. At most about 25 spoken words per
10-second line. One fixed voice per character for the whole series
(see `references/voice-lock.md`): one voice id plus locked settings,
per-line emotion via bracket tags (at most two per passage),
punctuation doing the rest. Read every line aloud; cut
self-explaining lines; short sentences; `[PAUSE]` markers.

## 3. Shot cards

Write one shot card per shot (`assets/shot-card-template.md`): camera
and lens, start-frame lock, end-frame target, generation prompt,
negative prompt, audio cue, continuity checkpoints. Shots are 4–8
seconds. The generation prompt carries the verbatim prompt block
(`assets/verbatim-block-template.md`) word-for-word into every clip:
identical style, lighting, and wardrobe description, plus the short
standard negative list.

## 4. Generate with frame chaining

Clip N's last frame is clip N+1's first frame (LF2FF chaining), with a
pose-continuity sentence in the next prompt ("arms already raised").
Prefer 5–10s clips: drift accumulates within a generation. Format is
2.39:1 anamorphic at 24fps. Colour-match at assembly.

## 5. Frame-15 audit

Check frame ~15 of each clip against the master kit — face, hair,
wardrobe. Run `scripts/audit-frame.py <kit-frame.png> <clip-frame.png>`
for a hash-distance report; the judgement stays human. Re-render
outliers instead of rewording prompts.

## 6. Mix and subtitles

Mix to `references/mix-spec.md` (48kHz/24-bit; dialogue −16 to −14
LUFS integrated; music bed −23 LUFS, sidechain-ducked 6–12 dB under
speech; one shared light reverb; one continuous room tone; true peak
≤ −1 dBTP). Verify with
`scripts/mix-check.py <loudnorm.json> <dialogue|music>`. Tamil
subtitles follow `references/tamil-subtitles.md`: ffmpeg libass renders
fonts about 4× the `FontSize` value, so use `FontSize=11` with
`MarginV=120` on 1080×1920, and keep each line under about 18
characters.

## Safety boundaries

- Free tooling only. Never use a paid API, key, or payment.
- Never publish anything without the user's verdict, and never ship a
  rough draft — polish before delivering.
- Never re-roll an approved shot.
