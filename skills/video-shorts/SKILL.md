---
name: video-shorts
description: "Turn a long video into vertical Shorts, Reels and TikToks. Transcribe with Whisper, score the best segments, snap cuts to sentence ends, render animated captions, and export platform-ready files. Use when the person asks for shorts, short clips, or a vertical cut of a long video."
---

# Video Shorts

Turn one long video into short vertical clips people actually watch. The pipeline is: check
the file, transcribe it, pick the strongest moments, cut on sentence ends, caption them, and
export one file per platform.

Source: adapted from Claude Shorts (https://github.com/AgriciDaniel/claude-shorts), MIT
license. The Remotion caption styles and the Whisper-first pipeline follow that project; the
wording here is SanRemes's own.

## What it needs

- A local video file the person owns or has permission to use. Only the person's own content
  or content they have permission to use — never download or cut someone else's video.
- ffmpeg and ffprobe on the machine, for probing, cutting and exporting.
- A Whisper transcription route: the server's Whisper support in `server/meetings/speech.ts`
  (cloud or local) for word-level timestamps, or a local faster-whisper install.
- Remotion, only for the animated-caption render. Without it, fall back to captions burned
  in with ffmpeg (see the `ffmpeg` skill).

## When to use this skill

- The person has a long video (a talk, podcast, lesson, call recording) and wants short
  vertical clips from it.
- They say "shorts", "short clips", "extract clips", "TikTok from this video", or "Reels
  from this video".

Do not use it for a video that needs a new look rather than new cuts (`reel-style` skill),
for a talking-head take that needs a full edit (`ghost-editor` skill), or for a single
operation such as one trim (`ffmpeg` skill).

## The pipeline

### 1. Preflight

Probe the file before doing anything else: duration, resolution, frame rate, audio tracks.
Report those numbers to the person, plus roughly how long the work will take. Stop if the
file is unreadable, has no audio, or is shorter than the shortest clip the person asked for.

### 2. Transcribe

Transcribe the whole video with word-level timestamps. The transcript is the material every
later step works from: segment boundaries, caption words and cut points all come from it, so
a bad transcript means bad cuts. Report the word count and the language detected.

### 3. Detect the content type

- **Talking head:** one person to camera. Face-tracked centre crop to 9:16.
- **Screen recording:** slides or a demo. Letterboxed layout: the content centred with dark
  padding, never stretched.
- **Podcast:** two or more speakers. Side-by-side speakers, or a centre crop when only one
  is on screen.

Ask the person if the detected type looks wrong.

### 4. Score and present candidate segments

Read the transcript and score segments for a short clip: a strong opening line in the first
three seconds, one idea per clip, a complete thought, no mid-sentence start or end. Present
the candidates with their start and end times and opening lines, and let the person pick and
adjust before any rendering. A clip is 15–60 seconds; a segment that needs more than 60
seconds to make sense is two clips or none.

### 5. Snap cuts to sentence ends

Move each chosen boundary to the nearest natural pause: the end of a sentence, a breath, a
silence. Never cut mid-word. If the transcript's timestamps are uncertain near a boundary,
favour cutting a little late over cutting a word in half.

### 6. Render with animated captions

Render each clip vertical at 1080x1920, 30 fps, with word-by-word captions in one of three
styles:

- **Bold:** large centred words, one or two at a time, the current word highlighted.
- **Bounce:** words pop in as they are spoken.
- **Clean:** small captions at the bottom, no highlight.

Use Remotion for these renders where it fits. Where it does not, burn the captions with
ffmpeg from the SRT (see the `ffmpeg` skill's burn-in step) and say so.

### 7. Export per platform

Export each clip with the platform preset in `server/video/ffmpeg-ops.ts`: YouTube Shorts,
Instagram Reels and TikTok, all 1080x1920, H.264 video, AAC audio, loudness matched to
-14 LUFS. Name files after the clip's opening line, not `clip-1.mp4`.

## Limits

- One idea per clip, at most about 60 seconds. Longer clips are not shorts.
- Captions come from the transcript: if a word is misheard, fix the transcript, never the
  caption alone.
- No new footage is generated here. A clip that needs B-roll or a new visual is a job for
  the `motion-graphics` or `reel-style` skill, not this one.
- Never invent a quote, a number or a claim the transcript does not contain.
