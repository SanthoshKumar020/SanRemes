# Voice lock

- One fixed voice id plus locked settings per character for the whole
  series. Clone from a short reference WAV if needed (Fish Audio 10s,
  ElevenLabs, Hume for emotion).
- Generate all dialogue before animating anything. Measure each line's
  real read time; the clip is exactly as long as its line.
- At most about 25 spoken words per 10-second line. A line never
  crosses a cut.
- Per-line emotion via bracket tags (ElevenLabs v3: at most two tags
  per passage); punctuation does the rest. Batch same-emotion scenes
  together.
- Distinct rhythm per character. Interruptions allowed. Cut
  self-explaining lines. Short sentences. `[PAUSE]` markers. Read
  every line aloud.
- Lip sync: Sync Labs API for bulk dubbing, LatentSync for hero shots,
  Wav2Lip for bulk self-hosted, or the generator's native voice binding
  when the dialogue shot is generated directly.
