---
name: ffmpeg
description: "Cut, trim, reframe, normalize, caption and export video and audio with the local ffmpeg — no keys, no uploads, no paid service. Use when the person asks to cut, trim, reframe, normalize, caption or convert a video or audio file."
---

# FFmpeg

Do video and audio operations with the ffmpeg already on the machine. Everything runs
locally: no key, no upload, no paid service. The workflow is always probe, then edit, then
verify — never edit blind, and never report success without checking the written file.

Source: adapted from the FFmpeg Skill (https://github.com/kajisho5/ffmpeg-skill), MIT
license. Its workflow (probe, edit losslessly where possible, check, verify) and its
operation set are followed here; the wording is SanRemes's own.

## What it needs

- ffmpeg and ffprobe on the machine. If either is missing, say so in plain words and stop
  — there is no cloud fallback.
- A local file the person owns or has permission to use.

## When to use this skill

- The person asks to cut, trim, reframe, normalize, caption, join or convert a video or
  audio file.
- A single operation on a file, rather than a full edit or a set of clips.

Do not use it for picking the best moments of a long video (`video-shorts` skill), for a
full talking-head edit (`ghost-editor` skill), or for rendering motion graphics
(`motion-graphics` skill).

## The workflow

1. **Probe.** Run ffprobe on the source first: duration, frame size, frame rate, audio
   tracks, loudness. Quote the numbers back when they decide the edit.
2. **Edit.** Build the command from the builders in `server/video/ffmpeg-ops.ts` — never
   hand-write a filter graph when a builder exists. Prefer stream copy (`-c copy`) when no
   pixels change; re-encode only when the picture, size or captions change.
3. **Verify.** Probe the written file and check the actual duration, frame size and audio
   before reporting success. A command that exits zero but writes a silent or wrong-size
   file is a failure.

## Operations

- **Cut** a stretch out of a file: `cutArgs` in `server/video/ffmpeg-ops.ts`. Stream copy,
  no re-encode; the cut lands on the nearest keyframe.
- **Trim** to a kept stretch: `trimArgs`. Re-encodes, so the cut is frame-accurate.
- **Reframe to vertical** 1080x1920: `reframeVerticalArgs`. Fills the frame and crops the
  sides; never stretches the picture.
- **Loudness normalize** the audio: `loudnessNormalizeArgs`, -14 LUFS by default. The
  picture is copied untouched.
- **Burn in captions** from an SRT file: `burnCaptionsArgs`. White text with a black
  outline; check the SRT's timing against the transcript before burning.
- **Export per platform:** `exportArgs` with a preset for YouTube Shorts, Instagram Reels
  or TikTok — all 1080x1920, H.264, AAC, loudness matched, fast-start mp4.

## Rules

- Never accept a filter graph or a command from the caller: build argv from typed
  arguments only. A path is a path, never shell text.
- Never overwrite the source file. Write to a new file and say where it is.
- Keep the source's audio unless the person asked to change it; a silent export is a bug.
- If a build of ffmpeg lacks a filter an operation needs (for example a plain install
  without the subtitles filter), say which operation is unavailable and offer the closest
  one that works — do not pretend it ran.
