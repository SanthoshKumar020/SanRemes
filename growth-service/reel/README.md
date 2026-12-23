# Reel pipeline

Turns a script JSON into a vertical (9:16, 1080×1920) reel MP4 with
burned-in captions, plus `.srt` and metadata `.json` sidecars.
**It never posts anything** — a human watches the result and posts it
manually (see the human gates in `docs/growth-engine.md`).

## Quick start

```sh
# Plan only: no ffmpeg/Kokoro needed, writes nothing.
node growth-service/reel/make-reel.mjs --dry-run
node growth-service/reel/make-reel.mjs --input script.json --dry-run

# Real render (needs ffmpeg on PATH).
node growth-service/reel/make-reel.mjs --input script.json \
  --capture capture.png --out out/reel.mp4
```

## Input JSON

```json
{
  "title": "SanRemes in 20 seconds",
  "voice": "af_heart",
  "disclosure": "Made with AI assistance (script/voice/edit); reviewed by a human before posting.",
  "capture": "capture.png",
  "lines": [
    "One person. A whole company to run.",
    { "text": "You approve what posts, sends, or pays. Always.", "seconds": 4 }
  ]
}
```

- `lines` (required, or `script` as newline-separated text): each line is
  a caption cue; duration is estimated at ~2.5 words/sec (min 2s) unless
  `seconds` is given.
- `captions`: optional `[{start, end, text}]` (seconds) to override the
  generated cues, or pass `--srt captions.srt` / `"srt": "path"` to burn
  an existing SRT instead.
- `capture`: product screenshot (`png/jpg/webp`, held for the duration) or
  screen recording (`mp4/mov/webm`, looped), centre-cropped to 9:16.
  `--capture` overrides it. With no capture, a plain dark placeholder
  background is rendered and the plan/metadata say so — replace it with a
  real capture before posting; never pass placeholder media off as real.
- `disclosure`: the AI-assistance line carried into the metadata (below).
  Keep it accurate for the actual reel.

## Voice: Kokoro or placeholder

- If `KOKORO_CMD` is set, it is invoked as
  `$KOKORO_CMD --text-file <script.txt> --out <voice.wav> --voice <voice>`
  (point it at your Kokoro install/wrapper; it runs locally, no network
  from this script).
- If it is not set, the audio track is a **placeholder**: silence by
  default, or a quiet tone with `--tone`. The dry-run plan and the output
  metadata both state this plainly, so a silent placeholder reel cannot be
  mistaken for a finished voiceover.

## Output

For `--out out/reel.mp4`:

| File | Contents |
|---|---|
| `out/reel.mp4` | 1080×1920, 30fps, H.264 + AAC, captions burned in |
| `out/reel.srt` | The caption cues used (unless an external `--srt` was given) |
| `out/reel.json` | Metadata: script lines, duration, capture kind, TTS engine/voice or placeholder note, warnings, and disclosure |

Disclosure block in the metadata:

```json
"disclosure": {
  "aiAssisted": true,
  "aiVoice": false,
  "onScreenText": "Made with AI assistance …",
  "captionText": "Made with AI assistance …",
  "humanReviewRequired": true,
  "posted": false
}
```

When posting (manually), put `captionText` in the post caption, keep the
disclosure visible on screen where the platform expects it, and use the
platform's AI-generated-content label when one exists.

## Notes

- `--dry-run` prints the full plan as JSON and invokes neither ffmpeg nor
  Kokoro, so it works on any machine with Node.
- No network calls, no uploads, no analytics. Rendering is local compute;
  keep outputs out of git (they are large) and delete renders you reject.
- Check captions against the voice before posting: estimated line timings
  drift if the real read is faster or slower — adjust `seconds` per line
  or supply an SRT.
