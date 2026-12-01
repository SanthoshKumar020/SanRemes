---
name: reel-style
description: "Edit your video in the style of a reference reel: branded motion graphics, sound design and frame-by-frame review. Use when the person hands over a reference reel and asks for their video to look like it."
---

# Reel Style

Give it a reference reel and your own footage, and it edits your footage in the reference's
style: the same framing, the same caption rhythm, the same motion graphics, the same sound.
The result is a finished edit with your words and your brand, not a copy of someone else's
video.

Source: original SanRemes work. The capability follows the same pipeline shape as the Video
Editor Agent skill pack (https://github.com/mrpaidsocial/mrpaidsocial-video-editor-agent),
which declares no license, so no text is taken from it — every word here is written for
SanRemes. Do not copy that project's wording, file names or prompts into this skill.

## What it needs

- Your own footage, and a reference reel you have the right to study. Only your own content
  or content you have permission to use — a reference reel is studied for its style, never
  re-uploaded, re-cut or passed off as yours.
- Your brand: colours, type, logo, and the words that must appear. Without a brand, the
  edit uses plain type and says so.
- ffmpeg and ffprobe on the machine. HyperFrames where the composition is authored as HTML.
- Free local sound only, when the edit needs generated sound effects or music — this computer's built-in voices or a local engine (VoiceStudio). The edit
  itself never needs a key.

## When to use this skill

- The person hands over a reference reel and asks for their video to look like it.
- They want a branded edit: their colours, their type, their motion graphics, their sound.

Do not use it for cutting clips out of a long video (`video-shorts` skill), for a single
operation such as one trim (`ffmpeg` skill), or when there is no reference reel — that is a
straight edit, and the `ghost-editor` skill covers it.

## The pipeline

### 1. Study the reference

Watch the reference reel frame by frame and write a style guide from it: framing and crop,
caption style and rhythm, the motion graphics that recur, the sound that marks a beat, the
pacing between cuts. The guide describes the look in words a builder can follow; it never
reproduces the reference's footage, audio or copy.

### 2. Plan the edit from the guide

Transcribe your footage with word-level timestamps, then storyboard it against the style
guide: which line goes where, which graphic marks which beat, where B-roll enters. Show the
person the storyboard — the plan, with times — before rendering anything.

### 3. Build the edit

Frame the footage to the guide (two crop candidates when the choice is close: show both),
lay the captions word by word in time with the speech, place the motion graphics and the
sound effects, and mix the music under the voice. One cut, one file per version; versions
are never overwritten.

### 4. Check the rendered file

Check the finished mp4 itself, not the plan: sample frames through the clip and look at
them, measure the loudness in dB, check every seam between cuts. A check that fails sends
the edit back to step 3 with the exact frame and time noted. Unavailable checks are
reported as unavailable, never as a clean pass.

### 5. Review and revise

Hand the person a review page for the version: the video, a way to leave a note on an exact
frame, and a list of open and resolved notes. Each round reads the notes back, screenshots
the exact frame per note, fixes it, and re-renders as a new version on the same page. A
per-note table records what changed, with evidence from the rendered file.

## Lanes

Pick the lane from what the person hands over:

- **Talking head plus brand:** the full pipeline above.
- **The person's own reel look:** one written spec — title banner, karaoke captions, callout
  boxes, silence-cut pacing — applied to new footage.
- **Multi-take screen, camera and mic:** cut a base edit from the takes first, lock it with
  the person, then the motion-graphics pass.
- **Event recap:** best take per line, pauses and restarts removed, supplied B-roll matched
  to the narration.
- **Many hooks, one recording:** split one long file of hooks into one tightened video per
  hook, each checked by re-transcribing its render.

## Limits

- Style is borrowed, footage is not. Nothing from the reference reel — no frame, no sound,
  no line of copy — appears in the delivered edit.
- A reference the person does not have the right to study is not studied. Ask where it came
  from if that is unclear.
- Never invent a quote, a number or a claim the footage does not contain.
- The review page is local unless the person asks for a shared link.
