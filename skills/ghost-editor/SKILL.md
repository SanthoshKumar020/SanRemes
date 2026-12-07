---
name: ghost-editor
description: "Turn a raw talking-head take into a finished reel: best takes, tight cuts, captions and graphics in 19 styles. Use when the person has a raw take and wants a finished reel, or names a style such as Clean OS or Seoul list."
---

# Ghost Editor

Raw talking-head take in, finished reel out. The editor watches the whole take, keeps the
best version of each line, cuts the stumbles, and finishes the reel in one of 19 named
styles with captions, scenes and sound.

Source: adapted from Ghost Editor (https://github.com/kurbaitaev/ghost-editor), MIT
license, version 0.3.0. Its styles, pipeline and self-check are followed here; the wording
is SanRemes's own.

## What it needs

- A Mac with Apple silicon. Linux and Intel Macs are untested by the upstream project, so
  say so plainly when the machine is not one.
- About 4 GB of disk. The install sets up ffmpeg, Node, Python, Whisper and OpenCV.
- A free Gemini API key, only for the B-roll check (the frames it checks go to Google).
  Without it, that check is skipped.
- This computer's built-in voices, only for the explainer style's narrator — no key needed.
- Time: a 60-second reel takes about 15 to 25 minutes of machine time on an M3 MacBook Air.
  Say that before starting, not after.

## When to use this skill

- The person has a raw take — stumbles, restarts and all — and wants a finished reel.
- They name a style, or ask for a reel "like this one" and hand over a reference reel.

Do not use it for cutting clips out of a long video (`video-shorts` skill), for a single
operation such as one trim (`ffmpeg` skill), or for a reel built from a script with no
footage (`motion-graphics` skill).

## The pipeline

1. **Transcribe the take.** Word-level timestamps, so every line can be found and every
   stumble located.
2. **Pick the best take of each line.** The take with the cleanest delivery wins; the rest
   drop out. The person never sees the bad tries in the finished reel.
3. **Cut.** Stumbles, long pauses and restarts go. Cuts land on sentence ends and breaths,
   never mid-word.
4. **Style it.** Apply one of the 19 styles below. A style is a look plus a layout: where
   the captions sit, what graphics appear, how B-roll enters.
5. **Self-check before delivery.** Pauses, sound levels, caption size, B-roll budget, and
   nothing on the person's face. A check that fails is fixed before the reel is handed over,
   not after.
6. **Approve a page, not a promise.** Show the person a page with a frame at every cut, so
   they can see the edit before the render finishes.

## The 19 styles

| Ask | You get |
| --- | --- |
| Clean OS | An Apple-ad talking head that lives inside your phone |
| Seoul list | A voice-over list over fast B-roll and white collage pages |
| RESULT | A warm podcast edit with navy cards and polaroids |
| stan style | A tool tutorial with your screen behind your head |
| Explainer | No camera: a narrator and a world that draws itself |
| POV montage | Smart-glasses or GoPro clips cut into a story |
| Face RESULT | RESULT around your face: paper props, polaroids and quote cards beside you, never on you |
| Kinetic doc | A black-and-white archive documentary with one red accent, words popping on as you say them |
| Whiteboard | A split screen: a marker board above draws each thought live, you below |
| Step Deck | A numbered tips deck: giant italic numerals, word cards and prints cut between your face |
| Product page | A tool review laid out like a product page: real pictures, rebuilt UI, hairline drawings |
| Tactile paper | Your talk on printed paper that moves like stop-motion, with real page folds |
| Caption News | Big chunked captions, the keyword on a yellow block, source tags |
| News Package | You as the anchor of a TV news segment |
| Telestrator | Freeze the frame and draw on it like a sports replay |
| Halftone Dossier | A retro printed case file |
| Swiss Grid | A strict grid poster with one red |
| Data Story | Pencil charts of real, sourced numbers |
| Hologram HUD | A wireframe scan with target boxes |

Plus one-word presets: clean, editorial, meme, cinematic, launch, kinetic, pop.

## Limits

- The person's own footage only. Only their own content or content they have permission
  to use.
- Demo clips in the upstream project are the author's own reels: watch, do not reuse.
- A style that is not in the list can be described or shown: describe it, or hand over a
  reel, and a recipe is written for it. That is how the named styles were made.
- Tested in English and Russian. Other languages need a check of the transcript quality
  first.
